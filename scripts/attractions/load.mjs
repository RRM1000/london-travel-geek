// Loads data/attractions/attractions.json into the attractions table (upsert; rows no longer
// in the file are deleted). Notes that describe our research rather than the place are dropped.
// Run from the checkout that has work/.env:
//   node <ltg-review>/scripts/attractions/load.mjs <ltg-review>/data/attractions/attractions.json [--dry-run]
import fs from "node:fs";
import { connect } from "../db/lib.mjs";

const file = process.argv[2];
const dry = process.argv.includes("--dry-run");
if (!file) { console.error("usage: node load.mjs <attractions.json> [--dry-run]"); process.exit(1); }
const rows = JSON.parse(fs.readFileSync(file, "utf8"));

// Words that mark a working note (how we checked, what we could not read), never reader copy.
const WORKING = /not (read|stated|readable|confirmed|printed|found)|block|could not|couldn't|unclear|the page|operator('s)? (page|site)|left null|verify|domain|website|aggregator|agent|scrap|render|operator|home ?page|not (identifiable|published|shown|unambiguous|list)|does not print|as listed|as shown/i;
const cleanNotes = (n) => {
  if (!n) return null;
  const kept = String(n).split(" | ").filter((p) => !WORKING.test(p));
  return kept.length ? kept.join(" ") : null;
};
const days = (a) => [...new Set((a ?? []).map((d) => d[0].toUpperCase() + d.slice(1).toLowerCase()))];
const req = ["slug", "name", "kind", "area", "lat", "lng"];
const bad = rows.filter((r) => req.some((k) => r[k] === null || r[k] === undefined || r[k] === ""));
if (bad.length) { console.error("rows missing required fields:", bad.map((r) => r.slug)); process.exit(1); }

const cols = ["slug", "name", "kind", "area", "lat", "lng", "station", "interests", "visit_minutes", "price_band",
  "adult_price_gbp", "price_note", "free", "children", "hours", "closed_days", "closed_dates", "seasonal", "booking",
  "timed_entry", "indoor", "headline", "guide", "operator_url", "source_url", "checked_on", "notes", "shop_tags"];
const vals = rows.map((r) => ({
  ...r,
  interests: r.interests ?? [],
  shop_tags: r.shop_tags ?? [],
  free: !!r.free,
  headline: !!r.headline,
  closed_days: days(r.closed_days),
  closed_dates: r.closed_dates ?? [],
  children: r.children ? JSON.stringify(r.children) : null,
  hours: r.hours && Object.values(r.hours).some((x) => x !== null) ? JSON.stringify(r.hours) : null,
  notes: cleanNotes(r.notes),
}));
const dropped = rows.filter((r, i) => r.notes && vals[i].notes !== r.notes).length;
console.log(`${vals.length} rows; working notes trimmed on ${dropped}`);
if (dry) process.exit(0);

const c = await connect();
await c.query("begin");
for (const v of vals) {
  const ph = cols.map((_, i) => `$${i + 1}`).join(",");
  const set = cols.slice(1).map((k) => `${k}=excluded.${k}`).join(",");
  await c.query(`insert into attractions (${cols.join(",")}) values (${ph})
    on conflict (slug) do update set ${set}, updated_at=now()`, cols.map((k) => v[k] ?? null));
}
const del = await c.query("delete from attractions where not (slug = any($1)) returning slug", [vals.map((v) => v.slug)]);
await c.query("commit");
console.log(`upserted ${vals.length}, deleted ${del.rowCount}`);
await c.end();
