// Add the 3D layer to data/3d-maps/coal-drops-yard.json: the Coal Drops sheds with the
// Kissing Roofs, the gasholders, every other building as massing, the canal, and labels.
// Run after build-cdy.mjs. Heights are estimates from photos where no source gives one.
import fs from "node:fs";
import pc from "polygon-clipping";
const FILE = "C:/Users/rober/Projects/ltg-review/data/3d-maps/coal-drops-yard.json";
const data = JSON.parse(fs.readFileSync(FILE, "utf8"));
const osm = JSON.parse(fs.readFileSync("osm.json", "utf8")).elements;
const rel = JSON.parse(fs.readFileSync("osm-rel.json", "utf8")).elements;
const byId = (id) => osm.find((e) => e.id === id) ?? rel.find((e) => e.id === id);

const lon0 = -0.1262, lat0 = 51.5356, mLon = 111320 * Math.cos((lat0 * Math.PI) / 180), mLat = 111320;
const toM = ([lon, lat]) => [(lon - lon0) * mLon, (lat - lat0) * mLat];
const toLL = ([x, y]) => [Math.round((x / mLon + lon0) * 1e7) / 1e7, Math.round((y / mLat + lat0) * 1e7) / 1e7];
const r1 = (n) => Math.round(n * 10) / 10;
const geomM = (e) => e.geometry.map((p) => toM([p.lon, p.lat]));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]), norm = (a) => mul(a, 1 / len(a));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Heights relative to Granary Square / upper level (0). The yard is one storey lower.
const YARD = -5.5, EAVE = 4.5, RIDGE = 8.5, KISS = 17, GROUND = -1.2;
const levelElev = { L1: YARD, L2: 0, L3: EAVE };
data.levels.forEach((l) => (l.elevation = levelElev[l.id]));
data.allName = "3D view";

// ---- the sheds ----
// Outer edge (straight, away from the yard) from south end to north end, and the shed's nominal width.
function rayHit(poly, o, d) {
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1], e = sub(b, a);
    const den = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(den) < 1e-9) continue;
    const w = sub(a, o);
    const s = (w[0] * e[1] - w[1] * e[0]) / den, u = (w[0] * d[1] - w[1] * d[0]) / den;
    if (s > 0.3 && u >= 0 && u <= 1) best = Math.min(best, s);
  }
  return best;
}
const sheds = [
  { id: 222021572, name: "Western Coal Drops", A: [-64, 44], B: [-25, 134], inward: 1 },
  { id: 222021573, name: "Eastern Coal Drops", A: [-12, -32], B: [26.5, 116], inward: -1 },
];
const W = 15.5; // span of each shed, measured across both south gable ends
const surfaces = [], walls = [], tris = [];
const sections = []; // cross-sections of each roof, to read the roof height anywhere
for (const s of sheds) {
  const poly = geomM(byId(s.id));
  const u = norm(sub(s.B, s.A));
  // inward normal: left of u for the western shed, right for the eastern
  const n = s.inward > 0 ? [u[1], -u[0]] : [-u[1], u[0]];
  const L = len(sub(s.B, s.A));
  const Os = [], Rs = [], Is = [], bows = [];
  for (let t = 0.4; t <= L - 0.4 + 1e-6; t += Math.min(2, L / 60)) {
    const O = add(s.A, mul(u, t)), R = add(O, mul(n, W / 2));
    let dI = rayHit(poly, R, n);
    if (!isFinite(dI) || dI > 40) dI = W / 2;
    Os.push(O); Rs.push(R); Is.push(add(R, mul(n, dI))); bows.push(Math.max(0, dI - W / 2));
  }
  const bowMax = Math.max(...bows);
  const lipH = bows.map((b) => lerp(EAVE, KISS, smooth(b / bowMax)));
  // ridge rises a little where the lip lifts, so the inner slope sweeps rather than folds
  const ridgeH = bows.map((b) => lerp(RIDGE, RIDGE + 2.5, smooth(b / bowMax)));
  const P3 = (p, h) => [...toLL(p), r1(h)];
  surfaces.push({ kind: "slate", strip: [Os.map((p) => P3(p, EAVE)), Rs.map((p, i) => P3(p, ridgeH[i]))] });
  surfaces.push({ kind: "slate", strip: [Rs.map((p, i) => P3(p, ridgeH[i])), Is.map((p, i) => P3(p, lipH[i]))] });
  // Gable ends: brick triangle from the eaves to the ridge.
  for (const i of [0, Os.length - 1]) {
    const inner = add(Os[i], mul(n, W));
    tris.push({ kind: "brick", pts: [P3(Os[i], EAVE), P3(Rs[i], ridgeH[i]), P3(inner, EAVE)] });
  }
  // Brick walls of the shed: its straight rectangle, from the yard to the eaves.
  const rect = [s.A, s.B, add(s.B, mul(n, W)), add(s.A, mul(n, W)), s.A];
  walls.push({ kind: "brick", base: YARD, top: EAVE, ring: rect.map(toLL) });
  sections.push({ A: s.A, u, n, ts: Os.map((O) => (O[0] - s.A[0]) * u[0] + (O[1] - s.A[1]) * u[1]), dI: Is.map((I, i) => len(sub(I, Rs[i]))), ridgeH, lipH });
}
// Glass band of the Kissing Roofs floor: from the upper level's eaves to just under the roof.
const l3 = data.units.find((x) => x.level === "L3");
const roofAt = (p) => {
  let h = Infinity;
  for (const s of sections) {
    const w = sub(p, s.A), t = w[0] * s.u[0] + w[1] * s.u[1], d = w[0] * s.n[0] + w[1] * s.n[1];
    if (t < s.ts[0] - 1 || t > s.ts.at(-1) + 1 || d < -1) continue;
    let i = 0; while (i < s.ts.length - 1 && s.ts[i + 1] < t) i++;
    if (d <= W / 2) { h = Math.min(h, lerp(EAVE, s.ridgeH[i], Math.max(0, d) / (W / 2))); continue; }
    const f = (d - W / 2) / Math.max(0.1, s.dI[i]);
    if (f <= 1.15) h = Math.min(h, lerp(s.ridgeH[i], s.lipH[i], Math.min(1, f)));
  }
  return isFinite(h) ? h : EAVE + 3;
};
walls.push({ kind: "glass", base: EAVE, ring: l3.polygon.map((ll) => { const p = toM(ll); return [...ll, r1(Math.max(EAVE + 1.5, roofAt(p) - 0.8))]; }) });

// ---- gasholders: Victorian guide frames, three with flats inside ----
const circle = (id) => { const pts = geomM(byId(id)); const c = mul(pts.reduce((a, p) => add(a, p), [0, 0]), 1 / pts.length); return { c, r: pts.reduce((a, p) => a + len(sub(p, c)), 0) / pts.length }; };
const gasholders = [
  { frame: 1106694290, core: 544908184, coreH: 33 },
  { frame: 1106694288, core: 544908186, coreH: 27 },
  { frame: 1106694289, core: 544908185, coreH: 23 },
  { frame: 453267219, park: true },
].map((g) => {
  const f = circle(g.frame);
  const out = { centre: toLL(f.c), radius: r1(f.r), height: g.park ? 25 : 32, columns: 16, tiers: g.park ? 2 : 3, base: GROUND };
  if (g.core) { const k = circle(g.core); out.core = { centre: toLL(k.c), radius: r1(k.r), height: g.coreH }; }
  if (g.park) out.park = true;
  return out;
});

// ---- other buildings as plain massing ----
const H = (t) => {
  if (t.height) return parseFloat(t.height);
  if (t["building:levels"]) return parseFloat(t["building:levels"]) * 3.4 + 1;
  return { house: 9, apartments: 24, residential: 24, commercial: 24, office: 30, university: 20, train_station: 18, church: 12 }[t.building] ?? 10;
};
const skip = new Set([222021572, 222021573, 834245600, 834276095, 1106694288, 1106694289, 1106694290]);
const BOX = { s: 51.5336, n: 51.5378, w: -0.1290, e: -0.1232 };
const inBox = ([lon, lat]) => lon >= BOX.w && lon <= BOX.e && lat >= BOX.s && lat <= BOX.n;
const buildings = [];
for (const e of osm) {
  const t = e.tags || {};
  if (e.type !== "way" || !(t.building || t["building:part"]) || !e.geometry || skip.has(e.id)) continue;
  if (t.building === "roof" || t.man_made === "gasometer") continue;
  const ring = e.geometry.map((p) => [p.lon, p.lat]);
  const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
  if (!inBox(c)) continue;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: r1(H(t)), base: GROUND, polygon: ring.map(([a, b]) => [Math.round(a * 1e7) / 1e7, Math.round(b * 1e7) / 1e7]) });
}
// Building outlines that are fully drawn by their parts would double up: drop an outline when 2+ parts sit inside it.
const ptIn = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const cen = (r) => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);
const keep = buildings.filter((b) => buildings.filter((o) => o !== b && ptIn(cen(o.polygon), b.polygon)).length < 2);

// ---- canal: the multipolygon's outline, clipped to the map ----
const canal = rel.find((e) => e.id === 140635072).geometry.map((p) => [p.lon, p.lat]);
const boxPoly = [[BOX.w - 0.002, BOX.s - 0.002], [BOX.e + 0.002, BOX.s - 0.002], [BOX.e + 0.002, BOX.n + 0.002], [BOX.w - 0.002, BOX.n + 0.002], [BOX.w - 0.002, BOX.s - 0.002]];
let canalPolys = [];
try {
  const closed = canal[0][0] === canal.at(-1)[0] && canal[0][1] === canal.at(-1)[1] ? canal : [...canal, canal[0]];
  canalPolys = pc.intersection([closed], [boxPoly]).map((p) => p[0]);
} catch (e) { console.error("canal", e.message); }

for (const p of canalPolys) for (const level of ["L1", "L2", "L3"]) data.outlines.unshift({ level, kind: "water", polygon: p.map(([a, b]) => [Math.round(a * 1e7) / 1e7, Math.round(b * 1e7) / 1e7]) });

data.context.buildings = keep;
// ---- green spaces, Camley Street Natural Park, and the way to the stations ----
const pk = JSON.parse(fs.readFileSync("osm-parks.json", "utf8")).elements;
const camley = JSON.parse(fs.readFileSync("camley.json", "utf8")).elements;
const ll7 = (g) => g.map((p) => [Math.round(p.lon * 1e7) / 1e7, Math.round(p.lat * 1e7) / 1e7]);
const PBOX = { s: 51.5326, n: 51.5385, w: -0.1300, e: -0.1222 };
const inP = ([lon, lat]) => lon >= PBOX.w && lon <= PBOX.e && lat >= PBOX.s && lat <= PBOX.n;
const parks = [];
for (const e of pk) {
  const t = e.tags || {};
  if (e.type !== "way" || !e.geometry || e.geometry.length < 4) continue;
  const kind = ["park", "garden", "nature_reserve"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : t.landuse === "forest" || t.natural === "wood" || t.natural === "scrub" || t.natural === "wetland" ? "wood" : null;
  if (!kind || !inP(cen(ll7(e.geometry)))) continue;
  parks.push({ kind, polygon: ll7(e.geometry) });
}
// Camley Street Natural Park: woodland round a pond (the relation's inner ring).
const cOuter = camley.find((e) => e.id === 4256248), cPond = camley.find((e) => e.id === 29230411);
parks.push({ kind: "wood", polygon: ll7(cOuter.geometry), holes: [ll7(cPond.geometry)] });
for (const level of ["L1", "L2", "L3"]) data.outlines.unshift({ level, kind: "water", polygon: ll7(cPond.geometry) });
data.context.parks = parks;

// The two stations as massing, so the way south reads at a glance.
const st = [
  { id: 260720558, name: "King's Cross station", height: 22 },
  { id: 4256246, name: "St Pancras International", height: 30.5 },
];
for (const s of st) {
  const e = pk.find((x) => x.id === s.id);
  if (e) data.context.buildings.push({ name: s.name, height: s.height, base: GROUND, polygon: ll7(e.geometry) });
}
const stationNodes = [
  { name: "King's Cross station", id: 7159162454 },
  { name: "St Pancras International", id: 3662847634 },
];
data.facilities = (data.facilities ?? []).filter((f) => f.type !== "station");
for (const s of stationNodes) {
  const n = pk.find((x) => x.id === s.id);
  for (const level of ["L1", "L2", "L3"]) data.facilities.push({ type: "station", name: s.name, level, point: [n.lon, n.lat] });
}
const wayCentre = (id) => { const e = pk.find((x) => x.id === id) ?? osm.find((x) => x.id === id); return cen(ll7(e.geometry)); };
const parkLabels = [
  { text: "Camley Street Natural Park", kind: "park", point: cen(ll7(cOuter.geometry)) },
  { text: "Lewis Cubitt Park", kind: "park", point: wayCentre(347275186) },
  { text: "Wharf Road Gardens", kind: "park", point: wayCentre(581001320) },
  { text: "Somers Town Bridge", kind: "bridge", point: wayCentre(507018236) },
  { text: "King's Cross and St Pancras stations", kind: "pointer", dir: "down", point: [-0.12462, 51.53425] },
  { text: "Camden Market: 25 min along the canal", kind: "pointer", dir: "up-left", point: [-0.1278, 51.5365], href: "/articles/camden-market-guide/" },
];

data.context.surfaces = surfaces;
data.context.tris = tris;
data.context.walls = walls;
data.context.gasholders = gasholders;
// The square is where its fountains are: the estate map draws them as water features on the upper level.
const area = (r) => Math.abs(r.map(toM).reduce((a, p, i, q) => { const n = q[(i + 1) % q.length]; return a + p[0] * n[1] - n[0] * p[1]; }, 0) / 2);
const lm = data.outlines.filter((o) => o.kind === "water" && o.level === "L2" && o.polygon.length < 20).sort((a, b) => area(b.polygon) - area(a.polygon));
const fw = lm.slice(0, 4).flatMap((o) => o.polygon);
const fountains = toLL(mul(fw.map(toM).reduce((a, p) => add(a, p), [0, 0]), 1 / fw.length));
console.log("fountain pts", fw.length);
// ---- markets, the outdoor screen and the canal steps ----
// Points from the King's Cross estate map; the canopy outline from OSM; dates from kingscross.co.uk.
const lmPoint = (name, floor) => {
  const f = JSON.parse(fs.readFileSync("z18.json", "utf8")).features.find((x) => x.properties.name === name && x.geometry.type === "Point" && (!floor || x.properties.floor_name === floor));
  return f ? f.geometry.coordinates.map((v) => Math.round(v * 1e7) / 1e7) : null;
};
const canopy = rel.find((e) => e.id === 132741984);
const extras = [
  { name: "Canopy Market", category: "Market Stall", level: "L2", polygon: ll7(canopy.geometry), point: lmPoint("Canopy Market"),
    url: "https://www.kingscross.co.uk/event/canopy-market", note: "Covered market under the Victorian canopy: street food Wednesday to Sunday, makers' stalls Friday to Sunday." },
  { name: "Lower Stable Street Market", category: "Market Stall", level: "L1", point: lmPoint("Lower Stable Street Market"),
    note: "Stalls along the cobbled lane under the arches, at yard level." },
  { name: "King's Cross Winter Market", category: "Market Stall", level: "L2", point: fountains, until: "2027-01-03",
    note: "Festive market in Granary Square, 26 November 2026 to 3 January 2027: food and drink, makers and live music. Free." },
  { name: "Everyman Screen on the Canal", category: "Entertainment", level: "L2", point: lmPoint("Everyman Screen on the Canal"),
    note: "Free outdoor films from late June to mid-August, watched from the Granary Square steps." },
];
for (const x of extras) if (x.point || x.polygon) data.units.push(x);
const stepsPt = lmPoint("Granary Square Steps");
data.context.labels = [
  { text: "Coal Drops Yard", kind: "area", point: toLL([-30, 40]) },
  { text: "Granary Square", kind: "area", point: fountains },
  { text: "Gasholder Park", kind: "area", point: toLL(circle(453267219).c) },
  { text: "Regent's Canal", kind: "water", point: toLL([-20, -128]) },
  ...parkLabels,
  ...(stepsPt ? [{ text: "Granary Square steps", kind: "park", point: stepsPt }] : []),
];
fs.writeFileSync(FILE, JSON.stringify(data));
console.log({ buildings: keep.length, dropped: buildings.length - keep.length, surfaces: surfaces.length, gasholders: gasholders.length, canal: canalPolys.length, canalPts: canalPolys.map((p) => p.length), bytes: fs.statSync(FILE).size });
