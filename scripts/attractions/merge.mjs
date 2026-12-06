// Merges the agents' attraction files (data/attractions/A.json, B.json, C.json) into
// data/attractions/attractions.json: one row per attraction, preferring filled fields.
// Rows match on slug, or on a normalised name. Re-runnable; overrides.json (hand fixes) wins.
//   node scripts/attractions/merge.mjs
import fs from "node:fs";

const dir = "data/attractions";
const parts = ["A", "B", "C", "S"].filter((p) => fs.existsSync(`${dir}/${p}.json`));
const ovPath = `${dir}/overrides.json`;
const overrides = fs.existsSync(ovPath) ? JSON.parse(fs.readFileSync(ovPath, "utf8")) : {};
const aliases = overrides._aliases ?? {};   // duplicate slug -> the slug it merges into
const rows = parts.flatMap((p) => JSON.parse(fs.readFileSync(`${dir}/${p}.json`, "utf8"))
  .map((r) => ({ ...r, slug: aliases[r.slug] ?? r.slug, _from: p })));

const norm = (s) => String(s ?? "").toLowerCase()
  .replace(/&/g, "and").replace(/\b(the|london)\b/g, "").replace(/[^a-z0-9]/g, "");
const filled = (v) => v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)
  && !(typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => x === null));

const groups = new Map();      // key -> merged row
const keyOf = new Map();       // slug or norm name -> key
for (const r of rows) {
  const ks = [r.slug, norm(r.name), norm(r.slug)].filter(Boolean);
  let key = ks.map((k) => keyOf.get(k)).find(Boolean);
  if (!key) key = r.slug;
  const m = groups.get(key);
  if (!m) groups.set(key, { ...r, _from: [r._from] });
  else {
    for (const [k, v] of Object.entries(r)) {
      if (k === "_from") continue;
      if (k === "interests") m.interests = [...new Set([...(m.interests ?? []), ...(v ?? [])])];
      else if (k === "closed_dates" || k === "closed_days") m[k] = [...new Set([...(m[k] ?? []), ...(v ?? [])])];
      else if (k === "notes" && filled(v) && filled(m.notes) && v !== m.notes) m.notes = `${m.notes} | ${v}`;
      else if (k === "hours" && filled(v)) {
        m.hours = m.hours && filled(m.hours) ? Object.fromEntries(Object.entries({ ...v, ...m.hours }).map(([d, h]) => [d, h ?? v[d] ?? null])) : v;
      } else if (k === "guide" && filled(v) && filled(m.guide)) {
        // a dedicated guide (its slug contains the attraction's) beats a round-up
        const own = (g) => g.split("#")[0].includes(m.slug.split("-")[0]);
        if (!own(m.guide) && own(v)) m.guide = v;
      } else if (!filled(m[k]) && filled(v)) m[k] = v;
    }
    m._from.push(r._from);
  }
  for (const k of ks) keyOf.set(k, key);
}

let out = [...groups.values()];
out = out.filter((r) => overrides[r.slug] !== null)
  .map((r) => { const { _aliases, ...rest } = r; return rest; })
  .map((r) => (overrides[r.slug] ? { ...r, ...overrides[r.slug] } : r))
  .sort((a, b) => a.slug.localeCompare(b.slug));
fs.writeFileSync(`${dir}/attractions.json`, JSON.stringify(out, null, 2) + "\n");

const nonWalk = out.filter((r) => r.kind !== "walk");
const missing = (f) => nonWalk.filter((r) => !filled(r[f])).length;
console.log(`${rows.length} rows in -> ${out.length} attractions (${out.filter((r) => r._from.length > 1).length} seen by more than one agent)`);
console.log(`non-walk ${nonWalk.length}: no hours ${missing("hours")}, no price ${nonWalk.filter((r) => !r.free && !filled(r.adult_price_gbp)).length}, no booking ${missing("booking")}, headline ${out.filter((r) => r.headline).length}`);
