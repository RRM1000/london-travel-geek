// Fallback for osm-cg.mjs when every Overpass server is busy: the same area from the main OpenStreetMap
// API (map calls, in tiles), rewritten into Overpass's "out geom tags" shape so build-cg.mjs reads it
// unchanged. Writes osm-cg.json in the current folder.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const W = -0.1312, E = -0.1182, S = 51.5082, N = 51.5162, NX = 4, NY = 3;
const nodes = new Map(), ways = new Map(), rels = new Map();
for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
  const w = W + ((E - W) * i) / NX, e = W + ((E - W) * (i + 1)) / NX, s = S + ((N - S) * j) / NY, n = S + ((N - S) * (j + 1)) / NY;
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${w.toFixed(5)},${s.toFixed(5)},${e.toFixed(5)},${n.toFixed(5)}`;
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  const d = await r.json();
  for (const el of d.elements) (el.type === "node" ? nodes : el.type === "way" ? ways : rels).set(el.id, el);
  console.log(`tile ${i},${j}:`, d.elements.length, "elements");
}
const elements = [];
for (const n of nodes.values()) if (n.tags) elements.push({ type: "node", id: n.id, lat: n.lat, lon: n.lon, tags: n.tags });
for (const w of ways.values()) {
  const geometry = w.nodes.map((id) => nodes.get(id)).map((n) => (n ? { lat: n.lat, lon: n.lon } : null));
  // A way cut by the edge of the extract keeps only the nodes inside it.
  elements.push({ type: "way", id: w.id, geometry: geometry.some((g) => !g) ? geometry.filter(Boolean) : geometry, tags: w.tags || {} });
}
for (const r of rels.values()) {
  const pts = r.members.filter((m) => m.type === "way" && ways.has(m.ref)).flatMap((m) => ways.get(m.ref).nodes.map((id) => nodes.get(id)).filter(Boolean));
  if (!pts.length) continue;
  const lat = pts.map((p) => p.lat), lon = pts.map((p) => p.lon);
  const members = r.members.filter((m) => m.type === "way" && ways.has(m.ref)).map((m) => ({ type: "way", ref: m.ref, role: m.role, geometry: ways.get(m.ref).nodes.map((id) => nodes.get(id)).filter(Boolean).map((n) => ({ lat: n.lat, lon: n.lon })) }));
  elements.push({ type: "relation", id: r.id, bounds: { minlat: Math.min(...lat), maxlat: Math.max(...lat), minlon: Math.min(...lon), maxlon: Math.max(...lon) }, members, tags: r.tags || {} });
}
fs.writeFileSync("osm-cg.json", JSON.stringify({ elements }));
console.log("osm-cg.json", elements.length, "elements");
