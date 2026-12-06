// Preview kinds countdown-30, countdown-7 and countdown-1 (Agent P). Loaded by scripts/mailer/preview.mjs.
//
// Without --fixtures: builds what the live database says would go out on --date (default today). Read-only; with no real
// subscribers that is usually nothing.
// With --fixtures: takes the fixture trips from scripts/planner/fixtures/trips.json and moves each so it arrives exactly
// N days after the date (N = 30, 7 or 1), builds its plan with the real engine and live data, then builds the email.
// Everything stays in memory; nothing is written to the database. --only=<name part> picks fixtures (default: four of them).
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const DEFAULT_FIXTURES = ["03-shoestring", "09-treat-couple", "12-history", "33-hard-to-book"];
const DAYS = { "countdown-30": 30, "countdown-7": 7, "countdown-1": 1 };

export const kinds = Object.keys(DAYS);

export async function run(kind, c) {
  const { REPO, args, query, today, write } = c;
  const mod = await import(pathToFileURL(`${REPO}/supabase/functions/mailer/countdown-build.ts`).href);
  const { loadPlannerData } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/itinerary/data.ts`).href);
  const { buildPlan } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/itinerary/engine.ts`).href);
  const { addDays, diffDays } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/mail/dates.ts`).href);

  // The real sources. A source that fails answers null, exactly as in the edge function.
  const fetchJson = async (url) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json", "user-agent": "londontravelgeek.co.uk mailer preview" } });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  };
  const deps = { query, fetchJson, today, unsubscribeUrl: "https://www.londontravelgeek.co.uk/newsletter/unsubscribe/?t=PREVIEW" };

  let trips;
  if (args.fixtures) {
    const fx = JSON.parse(fs.readFileSync(`${REPO}/scripts/planner/fixtures/trips.json`, "utf8"));
    const wanted = args.only ? [String(args.only)] : DEFAULT_FIXTURES;
    const data = await loadPlannerData(query);
    trips = [];
    for (const f of fx.trips.filter((t) => t.answers.arrive && wanted.some((w) => t.name.includes(w)))) {
      const len = diffDays(f.answers.arrive, f.answers.depart);
      const arrive = addDays(today, DAYS[kind]);
      const answers = { ...f.answers, arrive, depart: addDays(arrive, len) };
      const plan = buildPlan(answers, data, today);
      trips.push({ trip_id: f.name, public_id: f.name, arrive, depart: answers.depart, answers, plan });
    }
  } else {
    trips = await mod.selectEligible(query, kind, today);
  }

  console.log(`${kind} for ${today}: ${trips.length} trip(s)${args.fixtures ? " (fixtures)" : ""}`);
  for (const trip of trips) {
    const mail = await mod.buildCountdown(kind, trip, deps);
    if (!mail) { console.log(`  ${trip.public_id}: nothing to send`); continue; }
    write(kind, trip.public_id, mail);
    const problems = check(kind, mail);
    console.log(`  ${problems.length ? "FAIL" : "ok  "} ${trip.public_id} ${trip.arrive}: ${mail.subject}`);
    for (const p of problems) console.log(`       - ${p}`);
  }
}

// Link and wording checks every countdown email must pass.
function check(kind, mail) {
  const out = [];
  const hrefs = [...mail.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  for (const h of hrefs) {
    if (/londontravelgeek\.co\.uk/.test(h) && !/unsubscribe/.test(h) && !h.includes(`utm_campaign=${kind}`)) out.push(`own link without utm: ${h}`);
    if (/booking\.com|expedia\.|agoda|tripadvisor|trivago/.test(h)) out.push(`link to another booking site: ${h}`);
    if (/getyourguide\.com/.test(h) && !/partner_id=WWP7I0R/.test(h)) out.push(`GetYourGuide link without our partner id: ${h}`);
    if (/F71L4IS/.test(h)) out.push(`wrong GetYourGuide id: ${h}`);
  }
  if (!/Unsubscribe/.test(mail.html) || !/unsubscribe/i.test(mail.text)) out.push("no unsubscribe link");
  if (/undefined|\bnull\b|\bNaN\b|\[object/.test(mail.text)) out.push("stray undefined/null/NaN in text");
  if (/couldn't|could not|unavailable|didn't load|did not load/i.test(mail.text)) out.push("wording about a missing source");
  return out;
}
