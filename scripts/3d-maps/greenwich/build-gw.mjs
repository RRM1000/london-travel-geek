// Build data/3d-maps/greenwich.json from the OpenStreetMap extract (osm-gw.json, thames-gw.json) and
// the ground heights in elev-gw.json, all written by osm-gw.mjs: Maritime Greenwich from the pier and
// the Foot Tunnel up through Greenwich Park to the Royal Observatory. Buildings with their real
// heights, the river, the railway, the sights, and every named restaurant, pub and shop on the
// Greenwich side. Everything sits on one street level; the viewer has no terrain, so the climb to the
// Observatory is told on a pointer label: the walking time over OSM footways at 80 m a minute, and the
// height gained from the ground model. Run from the folder holding the extracts.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/greenwich.json";
const osm = JSON.parse(fs.readFileSync("osm-gw.json", "utf8")).elements;
const elev = JSON.parse(fs.readFileSync("elev-gw.json", "utf8"));
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);
const byId = (id) => osm.find((e) => e.id === id);

const BOX = { w: -0.0185, e: 0.0065, s: 51.4710, n: 51.4880 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : e.bounds ? [r6((e.bounds.minlon + e.bounds.maxlon) / 2), r6((e.bounds.minlat + e.bounds.maxlat) / 2)] : null);

// ---- the river ----
// Here OSM maps the Thames as closed water areas (Deptford reach, the Greenwich reach) plus one open
// outer way of the river relation round the Peninsula, which closes far outside the map.
const riverWays = [
  ...osm.filter((e) => e.type === "way" && e.geometry && T(e).natural === "water" && T(e).water === "river"),
  ...JSON.parse(fs.readFileSync("thames-gw.json", "utf8")).elements.filter((e) => e.type === "way" && e.geometry),
];
const key = (p) => p.join();
const rivers = riverWays.map(ring).map((c) => (key(c[0]) === key(c[c.length - 1]) ? c : [...c, c[0]]));
const creek = osm.filter((e) => e.type === "way" && e.geometry && T(e).natural === "water" && T(e).name === "Deptford Creek").map(ring);
const inWater = (p) => rivers.some((r) => inRing(p, r));
// The Greenwich side is the bank with the river to its north. A point on the water (a pier) belongs
// to whichever bank is nearer.
const STEP = 0.00004;
const toLand = (p, dir) => { for (let y = p[1], n = 0; n < 400; n++, y += dir * STEP) if (!inWater([p[0], y])) return n; return 999; };
const onSouthSide = (p) => {
  if (inWater(p)) return toLand(p, -1) < toLand(p, 1);
  for (let y = p[1]; y < BOX.n + 0.004; y += STEP) if (inWater([p[0], y])) return true;
  return false;
};

const CAT = (t) => {
  const a = t.amenity, s = t.shop, l = t.leisure, tu = t.tourism;
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "food_court", "ice_cream", "biergarten"].includes(a)) return "Food & Drink";
  if (["cinema", "theatre", "arts_centre", "nightclub", "concert_hall"].includes(a) || ["bowling_alley", "amusement_arcade", "escape_game"].includes(l)) return "Entertainment";
  if (["museum", "gallery", "attraction", "aquarium"].includes(tu)) return "Sights";
  if (tu === "hotel" || tu === "guest_house") return "Hotels";
  if (["fitness_centre", "sports_centre"].includes(l)) return "Beauty & Health";
  if (a === "marketplace") return "Market Stall";
  if (["bank", "post_office", "bureau_de_change", "pharmacy"].includes(a)) return a === "pharmacy" ? "Beauty & Health" : "Services";
  if (!s) return null;
  if (["clothes", "fashion", "boutique", "tailor", "shoes", "bag", "jewelry", "watches", "accessories"].includes(s)) return "Fashion";
  if (["cosmetics", "perfumery", "beauty", "hairdresser", "chemist", "optician"].includes(s)) return "Beauty & Health";
  if (["supermarket", "convenience", "greengrocer", "bakery", "butcher", "deli", "wine", "alcohol", "confectionery", "chocolate", "tea", "coffee", "beverages", "pastry", "health_food", "food", "seafood", "cheese"].includes(s)) return "Groceries";
  if (["books", "gift", "stationery", "newsagent", "florist", "art", "music", "games", "toys", "antiques", "second_hand"].includes(s)) return "Gifts & Books";
  if (s === "ticket") return null;
  return "Services";
};

// ---- the sights, placed from their own OSM objects and named as readers search for them ----
// Each is [OSM type, id, name, category]. A polygon is kept where OSM has a closed outline.
const SIGHTS = [
  ["way", 25608663, "Cutty Sark", "Sights"],
  ["way", 39821958, "Greenwich Pier", "Services"],
  ["way", 43649840, "Greenwich Foot Tunnel", "Sights"],
  ["way", 1031150753, "Painted Hall", "Sights"],
  ["way", 35535194, "Old Royal Naval College", "Sights"],
  ["way", 467807043, "Chapel of St Peter and St Paul", "Sights"],
  ["way", 25696035, "Greenwich Market", "Market Stall"],
  ["way", 183090506, "National Maritime Museum", "Sights"],
  ["relation", 15327162, "Queen's House", "Sights"],
  ["way", 4483968, "Greenwich Park", "Sights"],
  ["way", 268533448, "Royal Observatory", "Sights"],
  ["node", 13234863959, "Prime Meridian line", "Sights"],
  ["way", 53099372, "Ranger's House", "Sights"],
];
// OSM objects the general pass must skip: the sights above under their OSM names, the meridian drawn
// as a line across the park (its centre falls in the wrong place), the second Naval College outline,
// and the planetarium, closed for renovation.
const SKIP = new Set([...SIGHTS.map((s) => s[1]), 349836767, 349836770, 268533450, 1217996820, 268533449, 12883274419]);
const RENAME = { "Cutty Sark Cafe Restaurant & bar": "Cutty Sark Cafe Restaurant & Bar" };
const units = [];
const unplaced = [];
for (const [type, id, name, category] of SIGHTS) {
  const e = osm.find((x) => x.type === type && x.id === id);
  const p = e && ptOf(e);
  if (!p) { unplaced.push({ name, level: "L0", reason: `OSM ${type} ${id} missing from the extract` }); continue; }
  const r = e.type === "way" ? ring(e) : null;
  const poly = r && closed(r) && name !== "Greenwich Park" ? { polygon: r } : {};
  // A park's centre is open grass; the Observatory's courtyard sits at the top of it.
  units.push({ name, category, level: "L0", ...poly, point: p, ...(T(e).website ? { url: T(e).website } : {}), ...(T(e).opening_hours ? { hours: T(e).opening_hours } : {}), positionSource: "osm" });
}
const PRI = (e) => (["Sights", "Entertainment", "Hotels"].includes(CAT(T(e))) ? 0 : 1);
for (const e of osm.slice().sort((a, b) => PRI(a) - PRI(b))) {
  const t = T(e);
  if (!t.name || SKIP.has(e.id)) continue;
  const cat = CAT(t);
  if (!cat) continue;
  const p = ptOf(e);
  if (!p || !inBox(p) || !onSouthSide(p)) continue;
  const name = RENAME[t.name.trim()] ?? t.name.trim();
  if (units.some((u) => u.name === name && M(u.point, p) < 60)) continue;
  units.push({ name, category: cat, level: "L0", point: p, ...(t.website ? { url: t.website } : {}), ...(t.opening_hours ? { hours: t.opening_hours } : {}), positionSource: "osm" });
}

const levels = [{ id: "L0", name: "Street level", order: 0, elevation: 0 }];
const clip = (poly) => {
  const m = 0.0015, E = [[0, BOX.w - m, 1], [0, BOX.e + m, -1], [1, BOX.s - m, 1], [1, BOX.n + m, -1]];
  let out = poly.slice(0, -1);
  for (const [ax, v, sg] of E) {
    const inp = out; out = [];
    const ins = (p) => sg * (p[ax] - v) >= 0;
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      if (ins(a)) out.push(a);
      if (ins(a) !== ins(b)) { const t = (v - a[ax]) / (b[ax] - a[ax]); out.push([r6(a[0] + t * (b[0] - a[0])), r6(a[1] + t * (b[1] - a[1]))]); }
    }
  }
  return out.length > 2 ? [...out, out[0]] : null;
};
const outlines = [...rivers, ...creek].map(clip).filter(Boolean).map((p) => ({ level: "L0", kind: "water", polygon: p }));

// ---- facilities ----
const facilities = [];
for (const e of osm) {
  const t = T(e), p = ptOf(e);
  if (!p || !inBox(p) || !onSouthSide(p)) continue;
  if (t.amenity === "toilets") facilities.push({ type: "toilets", name: t.name || "Toilets", level: "L0", point: p });
}
const tunnelS = byId(43649840), tunnelN = byId(1186104790);
if (tunnelS) facilities.push({ type: "entrance", name: "Greenwich Foot Tunnel (south entrance)", level: "L0", point: cen(ring(tunnelS)) });
const STATIONS = [
  [6489626917, "Cutty Sark (DLR)"],
  [5469512667, "Greenwich (rail and DLR)"],
  [7159280033, "Maze Hill (rail)"],
  [7132099274, "Island Gardens (DLR)"],
];
const stationLabels = [];
for (const [id, name] of STATIONS) {
  const e = byId(id); if (!e) { console.log("no station", id); continue; }
  const p = ptOf(e);
  facilities.push({ type: "station", name, level: "L0", point: p });
  stationLabels.push({ text: name, kind: "station", point: [p[0], r6(p[1] - 0.00012)] });
}
const pier = byId(39821958);
if (pier) facilities.push({ type: "station", name: "Greenwich Pier (Uber Boat)", level: "L0", point: cen(ring(pier)) });

// ---- context: streets, rail, buildings, parks, labels ----
const KIND = { trunk: "main", primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", living_street: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path", bridleway: "path", track: "path" };
const parkRing = ring(byId(4483968));
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  const bridge = !!t.bridge && t.bridge !== "no";
  // Greenwich Park's paths are how readers climb the hill, so they stay even without names.
  const inPark = kind === "path" && line.some((p) => inRing(p, parkRing));
  if ((kind === "path" || kind === "lane") && !t.name && !bridge && !inPark) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line, ...(bridge ? { bridge: true } : {}) });
}
const rail = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !["rail", "light_rail"].includes(t.railway) || t.tunnel === "yes" || t.service) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  rail.push({ line, ...(t.bridge && t.bridge !== "no" ? { bridge: true } : {}) });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 12 : l * 3.4; };
const buildings = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0 && t.location !== "surface")) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.round(Math.max(H(t), base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" || t.natural === "wood" || t.natural === "scrub" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}

// ---- walking times: shortest path over OpenStreetMap's footways and streets ----
const graph = new Map();
const nkey = (p) => p.join();
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !t.highway || ["motorway", "construction", "proposed", "bus_guideway"].includes(t.highway) || t.access === "private" || t.access === "no" || t.foot === "no") continue;
  const line = ring(e);
  for (let i = 0; i < line.length - 1; i++) {
    const a = nkey(line[i]), b = nkey(line[i + 1]), d = M(line[i], line[i + 1]);
    if (!graph.has(a)) graph.set(a, []); if (!graph.has(b)) graph.set(b, []);
    graph.get(a).push([b, d]); graph.get(b).push([a, d]);
  }
}
const nearest = (p) => { let best = null, bd = Infinity; for (const k of graph.keys()) { const q = k.split(",").map(Number), d = M(p, q); if (d < bd) { bd = d; best = k; } } return [best, bd]; };
const walk = (from, to) => {
  const [s, ds] = nearest(from), [g, dg] = nearest(to);
  const dist = new Map([[s, 0]]), done = new Set();
  const q = [[0, s]];
  while (q.length) {
    q.sort((a, b) => a[0] - b[0]);
    const [d, k] = q.shift();
    if (done.has(k)) continue; done.add(k);
    if (k === g) return Math.round(d + ds + dg);
    for (const [n, w] of graph.get(k) || []) if (!done.has(n) && d + w < (dist.get(n) ?? Infinity)) { dist.set(n, d + w); q.push([d + w, n]); }
  }
  return null;
};
const mins = (m) => Math.max(1, Math.round(m / 80)); // 80 m a minute, an easy walking pace
// The top of the hill is the General Wolfe statue, outside the Observatory's gate, where the free view is.
const dlr = ptOf(byId(6489626917)), wolfe = ptOf(byId(463176793)), museum = elev.maritimeMuseum.point;
const toTop = walk(dlr, wolfe), museumToTop = walk(museum, wolfe);
const climb = Math.round((elev.wolfeStatue.elevation - elev.cuttySarkDlr.elevation) / 5) * 5;
console.log({ toTop, museumToTop, topMin: mins(toTop), museumMin: mins(museumToTop), climb });

const named = (n) => osm.find((e) => T(e).name === n && (e.geometry || e.bounds || e.type === "node"));
const at = (n) => { const e = typeof n === "number" ? byId(n) : named(n); return e ? ptOf(e) : null; };
const labels = [...stationLabels];
const L = (text, kind, name, extra = {}) => { const p = Array.isArray(name) ? name : at(name); if (p) labels.push({ text, kind, point: p, ...extra }); else console.log("no label point:", name); };
for (const [text, id] of [
  // The sights close together (the Painted Hall and the Naval College, the Queen's House and the museum)
  // carry their own unit names; only one label each, or they stack on top of one another.
  ["Cutty Sark", 25608663], ["Old Royal Naval College", 35535194], ["National Maritime Museum", 183090506],
  ["Royal Observatory", 268533448], ["Foot Tunnel, north end", 1186104790],
]) L(text, "area", id);
L("Greenwich Park", "park", [0.0016, 51.4752]);
L("River Thames", "water", [-0.0060, 51.4862]);
// The climb: a pointer partway up the hill from the Maritime Museum, its arrow on the bearing to the top.
const ptr = [r6(museum[0] + (wolfe[0] - museum[0]) * 0.45), r6(museum[1] + (wolfe[1] - museum[1]) * 0.45)];
labels.push({ text: `Observatory: ${mins(toTop)} min uphill from the DLR, ${climb} m climb`, kind: "pointer", dir: "down-right", point: ptr, href: "/articles/royal-observatory-greenwich-guide/" });

const data = {
  slug: "greenwich",
  name: "Maritime Greenwich",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
    { label: "Open Topo Data (EU-DEM)", url: "https://www.opentopodata.org/datasets/eudem/" },
  ],
  allName: "3D view",
  streetLevel: "L0",
  facades: true,
  // Open from the south, north up as on a paper map: the Observatory on the hill in front, the park
  // and the museums below it, and the Naval College, the Cutty Sark and the pier along the river.
  home: { centre: [-0.0054, 51.4798], span: 980, azimuth: 0 },
  levels,
  outlines,
  units,
  facilities,
  unplaced,
  context: { source: "© OpenStreetMap contributors", roads, rail, buildings, parks, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, byCat, facilities: facilities.length, roads: roads.length, rail: rail.length, buildings: buildings.length, parks: parks.length, labels: labels.length, outlines: outlines.length, unplaced: unplaced.map((u) => u.name), kb: Math.round(fs.statSync(OUT).size / 1024) });
