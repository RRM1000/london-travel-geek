// Runs the fixture trips through the itinerary engine against live (read-only) database data.
// Run from the main checkout, which holds work/.env and pg:
//   cd C:\Users\rober\Projects\london-travel-geek
//   node C:\Users\rober\Projects\ltg-review\scripts\planner\test-trips.mjs [--only=<name part>] [--out=<folder>]
// Writes <name>.json (the plan), <name>.html (the email) and <name>.txt into data/planner/test-output/.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO = "C:/Users/rober/Projects/ltg-review";
const IT = `${REPO}/supabase/functions/_shared/itinerary`;
const args = process.argv.slice(2);
const OUT = args.find((a) => a.startsWith("--out="))?.slice(6) ?? `${REPO}/data/planner/test-output`;
const only = (args.find((a) => a.startsWith("--only=")) ?? "").slice(7);

// Hotels and shows now live in planner_assets: run scripts/planner/sync-assets.mjs after changing src/data.

const { connect } = await import(pathToFileURL(`${REPO}/scripts/db/lib.mjs`).href);
const { loadPlannerData } = await import(pathToFileURL(`${IT}/data.ts`).href);
const { buildPlan } = await import(pathToFileURL(`${IT}/engine.ts`).href);
const { renderEmail } = await import(pathToFileURL(`${IT}/render.ts`).href);

const fx0 = JSON.parse(fs.readFileSync(`${REPO}/scripts/planner/fixtures/trips.json`, "utf8"));
const client = await connect();
const data = await loadPlannerData(async (sql, params) => (await client.query(sql, params)).rows);
await client.end();
// The lead reloads the attractions table from the merged files; until then apply the retag from overrides.json here.
// Shopping destinations (data/attractions/S.json) are not in the DB until the lead reloads it. When S.json exists, use the
// merged attractions.json as the attraction list (run scripts/attractions/merge.mjs first); otherwise add the fixture's fake rows.
if (fs.existsSync(`${REPO}/data/attractions/S.json`)) {
  data.attractions = JSON.parse(fs.readFileSync(`${REPO}/data/attractions/attractions.json`, "utf8"));
  console.log(`attractions read from attractions.json: ${data.attractions.length} rows, ${data.attractions.filter((a) => a.kind === "shopping").length} shopping`);
} else if (!data.attractions.some((a) => a.kind === "shopping")) {
  data.attractions.push(...(fx0.fakeShopping ?? []));
  console.log(`added ${(fx0.fakeShopping ?? []).length} fake shopping rows from the fixtures`);
}
const ov = JSON.parse(fs.readFileSync(`${REPO}/data/attractions/overrides.json`, "utf8"));
for (const a of data.attractions) if (ov[a.slug]?.interests) a.interests = ov[a.slug].interests;
console.log(`data: ${data.attractions.length} attractions, ${data.events.length} events, ${data.food.length} food, ${data.hotels.length} hotels, ${data.tours.length} tours`);

const fx = JSON.parse(fs.readFileSync(`${REPO}/scripts/planner/fixtures/trips.json`, "utf8"));
fs.mkdirSync(OUT, { recursive: true });

const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const byslug = new Map(data.attractions.map((a) => [a.slug, a]));
const BANNED = /hidden gem|best-kept secret|must-visit|a real treat|corpus|needs verifying|unconfirmed|confirm before publishing|could not|did not render|\bgoogle\b|\bTODO\b|undefined|\bnull\b/i;
const BANNED_CS = /\bNaN\b/;
let failures = 0;

for (const t of fx.trips) {
  if (only && !t.name.includes(only)) continue;
  const problems = [];
  const plan = buildPlan(t.answers, data, fx.today);
  const mail = renderEmail(plan, { tripUrl: "https://www.londontravelgeek.co.uk/my-trip/?id=TEST", unsubscribeUrl: "https://www.londontravelgeek.co.uk/newsletter/unsubscribe/?token=TEST" });

  const n = plan.days.length;
  const perDay = t.answers.pace === "relaxed" ? 2 : 3;
  let dayTrips = 0;
  const seen = new Set();
  for (const d of plan.days) {
    const daytime = d.slots.filter((s) => (s.slot === "morning" || s.slot === "afternoon") && s.kind !== "food" && s.kind !== "boat");
    if (daytime.length > perDay) problems.push(`day ${d.n}: ${daytime.length} daytime items, pace allows ${perDay}`);
    if (!d.slots.length) problems.push(`day ${d.n}: empty`);
    for (const s of d.slots) {
      if (!s.url || !/^https?:/.test(s.url)) problems.push(`day ${d.n}: ${s.slug} has no url`);
      if (BANNED.test(s.text) || BANNED.test(s.title) || BANNED_CS.test(s.text) || BANNED_CS.test(s.text)) problems.push(`day ${d.n}: banned wording in ${s.slug}: ${s.text}`);
      if (s.tour && (!/partner_id=WWP7I0R/.test(s.tour.url) || /F71L4IS/.test(s.tour.url))) problems.push(`day ${d.n}: tour link ${s.tour.url}`);
      if (s.kind === "food") continue;
      if (seen.has(s.slug) && s.slug !== "west-end-show") problems.push(`day ${d.n}: ${s.slug} repeated`);
      seen.add(s.slug);
      const a = byslug.get(s.slug);
      if (!a) continue;
      if (a.area?.startsWith("other:") && s.slot === "morning" && d.slots.filter((x) => x.kind !== "food").length === 1) dayTrips++;
      if (d.date) {
        const wd = WD[new Date(d.date + "T00:00:00Z").getUTCDay()];
        if ((a.closed_days ?? []).includes(wd)) problems.push(`day ${d.n}: ${s.slug} is closed ${wd}s`);
        const h = a.hours?.[wd.slice(0, 3).toLowerCase()];
        if (h === "closed") problems.push(`day ${d.n}: ${s.slug} hours say closed on ${wd}`);
        if (!h && !s.checkTimes && !(a.indoor === "no" && ["walk", "park", "garden", "landmark", "shopping"].includes(a.kind))) problems.push(`day ${d.n}: ${s.slug} has no hours but checkTimes is false`);
        if (a.slug === "london-eye" && d.date.slice(5, 7) === "01") problems.push("London Eye scheduled in January");
        if (a.slug === "buckingham-palace-state-rooms" && (d.date < "2027-07-08" || d.date > "2027-09-26")) problems.push("State Rooms scheduled out of season");
      }
    }
  }
  // How they get around, and their saved list.
  const all = plan.days.flatMap((d) => d.slots);
  const wants = t.answers.travel ?? [];
  if (wants.includes("boat") && !all.some((s) => s.kind === "boat")) problems.push("asked for boats, got none");
  if (!wants.includes("boat") && all.some((s) => s.kind === "boat")) problems.push("a boat nobody asked for");
  if (wants.includes("walk") && !all.some((s) => s.kind === "walk")) problems.push("asked to walk, got no walking route");
  if (plan.days.some((d) => d.date?.endsWith("12-25") && d.slots.some((s) => s.kind === "boat"))) problems.push("a boat on Christmas Day");
  if (t.answers.saved) {
    const sum = plan.saved?.placed + plan.saved?.left.length;
    if (sum !== t.answers.saved.length) problems.push(`${t.answers.saved.length} saved, ${sum} accounted for`);
    for (const x of plan.saved?.left ?? []) if (!x.text) problems.push(`no reason given for leaving out ${x.title}`);
  }
  if (n < 3 && dayTrips > 0 && !t.answers.dayTrips && !t.answers.interests.includes("day-trips")) problems.push("day trip on a trip shorter than three days");
  const allowed = t.answers.dayTrips ? Math.min(t.answers.dayTrips, n - 1) : 1;
  if (dayTrips > allowed) problems.push(`${dayTrips} day trips, allowed ${allowed}`);
  const dtDays = plan.days.filter((d) => d.slots.length === 1 && byslug.get(d.slots[0].slug)?.area?.startsWith("other:")).map((d) => d.n);
  if (dtDays.some((v, i) => i && v - dtDays[i - 1] < 2)) problems.push("day trips on consecutive days");
  for (const h of plan.hotels) if (/booking\.com|expedia\.|agoda|tripadvisor|trivago/.test(h.url)) problems.push(`hotel ${h.name} links to another booking site`);
  if (t.answers.stay.kind === "suggest" && plan.hotels.length < 3) problems.push(`only ${plan.hotels.length} hotels`);
  if (t.answers.stay.kind !== "suggest" && plan.hotels.length) problems.push("hotels given when not asked for");

  fs.writeFileSync(`${OUT}/${t.name}.json`, JSON.stringify({ answers: t.answers, plan }, null, 2) + "\n");
  fs.writeFileSync(`${OUT}/${t.name}.html`, mail.html);
  fs.writeFileSync(`${OUT}/${t.name}.txt`, `Subject: ${mail.subject}\n\n${mail.text}\n`);
  const items = plan.days.map((d) => d.slots.filter((s) => s.kind !== "food").length).join("/");
  console.log(`${problems.length ? "FAIL" : "ok  "} ${t.name}: ${n} days, items/day ${items}, bookNow ${plan.bookNow.length}, hotels ${plan.hotels.length}`);
  for (const p of problems) { console.log(`     - ${p}`); failures++; }
}
console.log(failures ? `${failures} problems` : "all rule checks passed");
process.exit(failures ? 1 : 0);
