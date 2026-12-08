// Flags trip-planner attractions whose own guide exists but which still point at a general page.
// The planner email and the trip countdown link each sight to attractions.guide, so a new
// single-attraction guide (london-eye-guide, harrods-guide) must be written into
// data/attractions/overrides.json, then merge.mjs and load.mjs re-run. Run before every push:
//   node scripts/planner/check-guides.mjs
import fs from "node:fs";

const rows = JSON.parse(fs.readFileSync("data/attractions/attractions.json", "utf8"));
const slugs = new Set(fs.readdirSync("src/content/articles").filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)));
const base = (g) => String(g ?? "").split("#")[0];
const candidates = (a) => {
  const s = a.slug.replace(/-london$/, "");
  return [`${a.slug}-guide`, `${s}-guide`, `${s}-london-guide`, `${a.slug}-day-trip`, `${s}-day-trip`, a.slug];
};

const out = [];
for (const a of rows) {
  const own = candidates(a).find((c) => slugs.has(c));
  if (own && base(a.guide) !== own) out.push(`${a.slug}: guide is "${a.guide ?? "none"}", own guide ${own} exists`);
  if (a.guide && !slugs.has(base(a.guide))) out.push(`${a.slug}: guide "${a.guide}" is not an article`);
}
if (out.length) {
  console.log(`${out.length} planner attraction(s) to fix in data/attractions/overrides.json:`);
  for (const l of out) console.log("  " + l);
  process.exit(1);
}
console.log(`planner guides: ok (${rows.length} attractions)`);
