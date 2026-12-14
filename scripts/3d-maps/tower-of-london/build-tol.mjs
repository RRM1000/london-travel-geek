// Build data/3d-maps/tower-of-london.json from the OpenStreetMap extract (osm-tol.json, thames-tol.json):
// the Tower of London's curtain walls, towers and White Tower with their OSM heights, the moat, the
// river and Tower Bridge, and the places visitors look for inside, each at its OpenStreetMap position.
// One street level. Run from the folder holding the extracts (osm-tol.mjs writes them).
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/tower-of-london.json";
const osm = JSON.parse(fs.readFileSync("osm-tol.json", "utf8")).elements;
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);
const byId = new Map(osm.map((e) => [e.type[0] + e.id, e]));
const get = (id) => { const e = byId.get(id); if (!e) throw new Error("missing OSM element " + id); return e; };
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : [r6((e.bounds.minlon + e.bounds.maxlon) / 2), r6((e.bounds.minlat + e.bounds.maxlat) / 2)]);

const BOX = { w: -0.0820, e: -0.0700, s: 51.5038, n: 51.5112 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
// The fortress: OSM's Tower of London outline follows the outer curtain wall.
const fortress = ring(get("w370870741"));
const near = (p, m) => inRing(p, fortress) || fortress.some((q) => M(p, q) < m);

// ---- the river ----
const riverWays = JSON.parse(fs.readFileSync("thames-tol.json", "utf8")).elements.filter((e) => e.type === "way" && e.geometry);
const chains = riverWays.map((w) => ring(w));
const key = (p) => p.join();
for (let merged = true; merged; ) {
  merged = false;
  outer: for (let i = 0; i < chains.length; i++) for (let j = 0; j < chains.length; j++) {
    if (i === j) continue;
    const a = chains[i], b = chains[j];
    let c = null;
    if (key(a[a.length - 1]) === key(b[0])) c = [...a, ...b.slice(1)];
    else if (key(a[a.length - 1]) === key(b[b.length - 1])) c = [...a, ...b.slice(0, -1).reverse()];
    else if (key(a[0]) === key(b[b.length - 1])) c = [...b, ...a.slice(1)];
    else if (key(a[0]) === key(b[0])) c = [...b.slice().reverse(), ...a.slice(1)];
    if (c) { chains[i] = c; chains.splice(j, 1); merged = true; break outer; }
  }
}
const rivers = chains.map((c) => (key(c[0]) === key(c[c.length - 1]) ? c : [...c, c[0]]));
const clip = (poly) => {
  const m = 0.0012, E = [[0, BOX.w - m, 1], [0, BOX.e + m, -1], [1, BOX.s - m, 1], [1, BOX.n + m, -1]];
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
const outlines = rivers.map(clip).filter(Boolean).map((p) => ({ level: "L0", kind: "water", polygon: p }));
// St Katharine Docks' basins.
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !(t.natural === "water" || t.water) || t.water === "river") continue;
  const r = ring(e); if (closed(r) && inBox(cen(r))) outlines.push({ level: "L0", kind: "water", polygon: r });
}
outlines.push({ level: "L0", kind: "open", polygon: fortress });
console.log({ riverWays: riverWays.length, rivers: rivers.map((r) => r.length), water: outlines.filter((o) => o.kind === "water").length });

// ---- the places visitors look for, each from an OpenStreetMap element ----
// [name on the map, OSM element, category, card note]. A polygon where OSM has an outline, a point otherwise.
const SIGHTS = [
  ["Jewel House (Crown Jewels)", "w369136185", "Sights", "The Crown Jewels, in the Waterloo Barracks"],
  ["White Tower", "w369135772", "Sights", "The Norman keep: St John's Chapel and the Line of Kings"],
  ["Traitor's Gate", "n3745441972", "Sights", "The river gate beneath St Thomas's Tower"],
  ["Bloody Tower", "w369135025", "Sights", null],
  ["Beauchamp Tower", "w369135026", "Sights", null],
  ["Tower Green", "w160628311", "Sights", null],
  ["Scaffold site", "n3453936562", "Sights", "Marked by a glass memorial on Tower Green"],
  ["Medieval Palace", "n11942067110", "Sights", "St Thomas's, Wakefield and Lanthorn Towers"],
  ["St Thomas's Tower", "w370870740", "Sights", null],
  ["Wakefield Tower", "w369135029", "Sights", null],
  ["Lanthorn Tower", "w369125627", "Sights", null],
  ["Ravens", "w516711299", "Sights", "The ravens' enclosure, by the Wakefield Tower"],
  ["Chapel Royal of St Peter ad Vincula", "w369136658", "Sights", null],
  ["Middle Tower", "w160628252", "Sights", "The entrance gate over the moat"],
  ["Byward Tower", "w59213567", "Sights", null],
  ["Bell Tower", "w369135027", "Sights", null],
  ["Salt Tower", "w369139030", "Sights", null],
  ["Martin Tower", "w369142726", "Sights", null],
  ["New Armouries Cafe", "n5043775732", "Food & Drink", null],
  ["Raven's Cafe", "n6018051912", "Food & Drink", null],
  ["Ticket office", "w55306498", "Services", "Historic Royal Palaces' Welcome Centre on Tower Hill"],
];
const units = [];
for (const [name, id, category, note] of SIGHTS) {
  const e = get(id), t = T(e);
  // Points only: an outline would draw as a coloured block over the stone, and Tower Green as a slab.
  units.push({
    name, category, level: "L0",
    point: ptOf(e),
    ...(t.website ? { url: t.website } : {}),
    ...(note ? { note } : {}),
    positionSource: "osm",
  });
}
// Cafés just outside the walls, on Tower Hill and the wharf.
for (const e of osm) {
  const t = T(e);
  if (!t.name || !["cafe"].includes(t.amenity)) continue;
  const p = ptOf(e);
  if (units.some((u) => u.name === t.name) || !near(p, 90) || inRing(p, fortress)) continue;
  units.push({ name: t.name, category: "Food & Drink", level: "L0", point: p, ...(t.website ? { url: t.website } : {}), positionSource: "osm" });
}
// Nothing in OpenStreetMap marks the Wall Walk's route, and Historic Royal Palaces' site map is not
// open to us, so it is listed but not drawn.
const unplaced = [{ name: "Wall Walk", level: "L0", reason: "no route in OSM; HRP site map not reachable" }];

// ---- facilities ----
const facilities = [{ type: "entrance", name: "Main entrance", level: "L0", point: ptOf(get("n734468431")) }];
for (const e of osm) {
  const t = T(e), p = ptOf(e);
  if (t.amenity === "toilets" && near(p, 120) && t.access !== "permit") facilities.push({ type: "toilets", name: "Toilets", level: "L0", point: p });
}
const stationLabels = [];
for (const [name, id, line] of [["Tower Hill", "n6260922569", "Underground"], ["Tower Gateway", "n6514289544", "DLR"], ["Tower Pier", "n2131782103", "river bus"]]) {
  const p = ptOf(get(id));
  facilities.push({ type: "station", name: `${name} (${line})`, level: "L0", point: p });
  stationLabels.push({ text: name, kind: "station", point: [p[0], r6(p[1] - 0.00012)] });
}

// ---- context: streets, buildings, parks ----
const KIND = { trunk: "main", trunk_link: "main", primary: "main", primary_link: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.area === "yes" || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  const bridge = !!t.bridge && t.bridge !== "no";
  if ((kind === "path" || kind === "lane") && !t.name && !bridge) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line, ...(bridge ? { bridge: true } : {}) });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 12 : l * 3.4; };
const raw = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (["roof", "cage"].includes(t.building) || t["building:part"] === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  raw.push({ e, t, r, part: !!t["building:part"] && !t.building });
}
// A building drawn in parts: its own outline would stand as one block over them, so it goes when its
// parts cover it and OSM gives it no height of its own.
const parts = raw.filter((b) => b.part);
const buildings = [];
for (const { e, t, r, part } of raw) {
  if (!part && !t.height && t.building !== "ruins" && parts.some((p) => inRing(cen(p.r), r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  const material = t["building:material"] === "timber_framed" ? "brick" : t["building:material"] === "concrete" ? "stone" : t["building:material"];
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.round(Math.max(H(t), base + 2) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(material ? { material } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
// The castle's towers and walls are stone; without a material, the façades would draw them as offices.
for (const b of buildings) if (!b.material && inRing(cen(b.polygon), fortress)) { b.material = "stone"; b.colour ??= "#dfd8bf"; }
for (const b of buildings) if (!b.material && M(cen(b.polygon), [-0.07537, 51.50553]) < 140) { b.material = "stone"; b.colour ??= "#d8cdb4"; }

// The outer curtain wall (OSM barrier=city_wall, the same line as the fortress outline) has no height
// in OSM. It is drawn as a 3 m band standing 6 m tall, an estimate.
const curtain = ring(get("w509001534"));
const LAT = 111300, LON = 69400;
const offsetIn = (pts, d) => {
  const n = pts.length - 1, out = [];
  // Signed area tells which side is inside.
  let a = 0; for (let i = 0; i < n; i++) a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  const s = a > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const v1 = [(c[0] - p[0]) * LON, (c[1] - p[1]) * LAT], v2 = [(q[0] - c[0]) * LON, (q[1] - c[1]) * LAT];
    const n1 = [-v1[1], v1[0]].map((x) => x / Math.hypot(...v1)), n2 = [-v2[1], v2[0]].map((x) => x / Math.hypot(...v2));
    const nx = n1[0] + n2[0], ny = n1[1] + n2[1], l = Math.hypot(nx, ny) || 1;
    out.push([r6(c[0] + (s * d * nx) / l / LON), r6(c[1] + (s * d * ny) / l / LAT)]);
  }
  return out;
};
const inner = offsetIn(curtain, 3);
// A thin loop: out along the wall line, back along the inner line, as one polygon with a hairline seam.
for (let k = 0; k < 4; k++) {
  // In four pieces, so each stays a simple polygon.
  const n = curtain.length - 1, a = Math.floor((k * n) / 4), b = Math.floor(((k + 1) * n) / 4);
  const outerSeg = curtain.slice(a, b + 1), innerSeg = [];
  for (let i = b; i >= a; i--) innerSeg.push(inner[i % n]);
  buildings.push({ height: 6, base: 0, polygon: [...outerSeg, ...innerSeg, outerSeg[0]], material: "stone", colour: "#dfd8bf" });
}

const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}

// ---- labels ----
const P = (id) => ptOf(get(id));
const labels = [...stationLabels];
// The sights inside the walls are units (interior3d below); the viewer names them as the reader zooms in,
// giving way to each other. Five carry a fixed name in the 3D view so the opening view reads.
for (const [text, id, height] of [["White Tower", "w369135772", 38], ["Jewel House", "w369136185", 20], ["Traitor's Gate", "n3745441972", 10], ["Middle Tower", "w160628252", 13]])
  labels.push({ text, kind: "area", point: P(id), height, view: "3d" });
labels.push({ text: "Tower Green", kind: "park", point: P("w160628311"), view: "3d" });
// The moat, dry and grassed, is OSM's "The Ditch"; the label point must fall inside it.
const MOAT = [-0.07650, 51.50925];
if (!inRing(MOAT, ring(get("w370870752")))) throw new Error("moat label is off the moat");
labels.push({ text: "Moat", kind: "park", point: MOAT });
labels.push({ text: "River Thames", kind: "water", point: [-0.0790, 51.5062] });
labels.push({ text: "St Katharine Docks", kind: "area", point: P("w403190624"), href: "/articles/eat-outside-london/#st-katharine-docks" });

const data = {
  slug: "tower-of-london",
  name: "Tower of London",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [{ label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" }],
  allName: "3D view",
  defaultView: "all",
  streetLevel: "L0",
  facades: true,
  // The sights inside the walls stay visible in the 3D view.
  interior3d: fortress,
  // Opens from the south bank, looking across the river at the fortress, with Tower Bridge in front on the right.
  home: { centre: [-0.07630, 51.50700], span: 500, azimuth: 345 },
  levels: [{ id: "L0", name: "Street level", order: 0, elevation: 0 }],
  outlines,
  units,
  facilities,
  unplaced,
  context: { source: "© OpenStreetMap contributors", roads, buildings, parks, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
console.log({ units: units.map((u) => u.name), facilities: facilities.map((f) => f.name), roads: roads.length, buildings: buildings.length, tallest: buildings.slice().sort((a, b) => b.height - a.height).slice(0, 5).map((b) => `${b.name || "?"} ${b.height}`), parks: parks.length, labels: labels.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
