// Which stations each guide's live travel panel shows (src/data/guide-stations.json).
//   node scripts/map-guide-stations.mjs          report anything new or changed
//   node scripts/map-guide-stations.mjs --write
// Area guides use nearestStations from their frontmatter; other guides use the first stations named under
// "Getting there". Read the report before writing: OVERRIDES settles a guide the text gets wrong.
import fs from "node:fs";
const { stations } = JSON.parse(fs.readFileSync("src/data/tfl-stations.json", "utf8"));
const OVERRIDES = JSON.parse(fs.readFileSync("data/guide-station-overrides.json", "utf8"));
const norm = (s) => s.toLowerCase().replace(/[’']/g, "").replace(/&/g, "and").replace(/\bst\.\s/g, "st ").replace(/[^a-z0-9]+/g, " ").trim();
const key = (s) => s.hub ?? s.ids[0];
const names = stations.flatMap((s) => s.names.map((n) => [norm(n), s])).concat(
  [["kings cross", "King's Cross St. Pancras"], ["kings cross st pancras", "King's Cross St. Pancras"], ["london bridge", "London Bridge"], ["heathrow", "Heathrow Terminals 2 & 3"]].map(([n, full]) => [n, stations.find((s) => s.names.includes(full))]),
).sort((a, b) => b[0].length - a[0].length);
// Words that are also ordinary English or part of another place's name need "station" or a bold/line name beside them.
const LOOSE = new Set(["bank", "angel", "temple", "oval", "monument", "victoria", "embankment", "barbican", "westminster", "euston", "stratford", "greenwich", "richmond", "wimbledon", "camden town", "covent garden", "knightsbridge", "borough", "hampstead", "south kensington", "paddington", "waterloo", "marylebone", "wapping", "bermondsey", "shoreditch high street", "brixton", "hackney central", "kew gardens", "wembley park", "tottenham hale", "canary wharf", "tower hill", "london bridge", "southwark"]);
function find(text) {
  const t = " " + norm(text.replace(/\]\([^)]*\)/g, "]")) + " ", hits = [], used = new Set();
  let mask = t;
  for (const [n, s] of names) {
    let i = -1;
    while ((i = mask.indexOf(` ${n} `, i + 1)) >= 0) {
      const around = t.slice(Math.max(0, i - 40), i + n.length + 45);
      const bad = (n === "bank" && /south bank |banks/.test(t.slice(i - 6, i + 7))) || /^ (road|street|lane|square|bridge road|pier|park|market|palace|abbey|cathedral|hall|centre)\b/.test(t.slice(i + n.length + 1, i + n.length + 14));
      if (bad) continue;
      const strong = /station|tube|line|dlr|underground|overground|elizabeth|minute|min |walk|nearest|jubilee|northern|central|district|circle|piccadilly|bakerloo|victoria|metropolitan/.test(around);
      if (LOOSE.has(n) && !strong) continue;
      if (!used.has(key(s))) { used.add(key(s)); hits.push([i, s]); }
      mask = mask.slice(0, i + 1) + "#".repeat(n.length) + mask.slice(i + 1 + n.length);
    }
  }
  return hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]);
}
const D = "src/content/articles/", out = {}, unmatched = [];
for (const f of fs.readdirSync(D).filter((f) => f.endsWith(".md"))) {
  const id = f.slice(0, -3), raw = fs.readFileSync(D + f, "utf8").replaceAll("\r\n", "\n");
  if (id in OVERRIDES) { if (OVERRIDES[id].length) out[id] = OVERRIDES[id].map((n) => { const s = stations.find((x) => x.names.includes(n) || key(x) === n); if (!s) throw new Error(`${id}: no station ${n}`); return key(s); }); continue; }
  const fm = raw.slice(0, raw.indexOf("\n---", 4)), near = /nearestStations:\n((?:\s+(?:-|lines).*\n?)+)/.exec(fm);
  const text = near ? [...near[1].matchAll(/name:\s*"?([^"\n]+)"?/g)].map((m) => `${m[1]} station`).join(". ") : (/\n#{2,3} (?:Getting there|How to get there|Getting here|Getting to)[^\n]*\n([\s\S]*?)(?=\n## |\n### |$)/i.exec(raw)?.[1] ?? "");
  if (!text) continue;
  const s = find(text).slice(0, 3); if (s.length) out[id] = s.map(key); else unmatched.push(id);
}
const file = "src/data/guide-stations.json", old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
const nm = (k) => stations.find((s) => key(s) === k).name;
for (const id of Object.keys(out).sort()) if (JSON.stringify(old[id]) !== JSON.stringify(out[id])) console.log(id, "=>", out[id].map(nm).join(", "));
console.log(Object.keys(out).length, "guides mapped; no station found:", unmatched.join(" ") || "none");
if (process.argv.includes("--write")) fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b))), null, 1) + "\n");
