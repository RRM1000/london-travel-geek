// Build data/3d-maps/coal-drops-yard.json from the King's Cross estate map tiles (z18.json)
// and OpenStreetMap (osm.json).
import fs from "node:fs";
import pc from "polygon-clipping";
// Spellings the estate map data gets wrong, set to the operator's own.
const FIX_NAME = { Parrillian: "Parrillan" };
const OUT = "C:/Users/rober/Projects/ltg-review/data/3d-maps/coal-drops-yard.json";
const lm = JSON.parse(fs.readFileSync("z18.json", "utf8")).features;
const osm = JSON.parse(fs.readFileSync("osm.json", "utf8")).elements;
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const LEVEL = { "Level 1": "L1", "Level 2": "L2", "Level 3": "L3" };

// Focus box: Coal Drops Yard, Granary Square, Gasholder Park and the canal between.
const BOX = { s: 51.5338, n: 51.5378, w: -0.1290, e: -0.1228 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
const inRBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= 51.5326 && y <= BOX.n; // streets run on south to the stations

// ---- merge tile-clipped pieces of each feature ----
const groups = new Map();
for (const f of lm) {
  if (!f.geometry.type.includes("Polygon")) continue;
  const p = f.properties;
  const key = `${p._layer}|${p.lm_id ?? p.uid ?? p.geom_id}|${p.floor_name}|${p.name ?? ""}|${p.type}`;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  if (!groups.has(key)) groups.set(key, { p, polys: [] });
  groups.get(key).polys.push(...polys);
}
const merged = [];
for (const { p, polys } of groups.values()) {
  let u;
  try { u = pc.union(...polys.map((x) => [x])); } catch { u = polys; }
  // Keep the largest outer ring with its holes.
  const area = (ring) => Math.abs(ring.reduce((a, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return a + x1 * y2 - x2 * y1; }, 0) / 2);
  for (const poly of u) merged.push({ p, ring: poly[0].map(([x, y]) => [r6(x), r6(y)]), holes: poly.slice(1).map((h) => h.map(([x, y]) => [r6(x), r6(y)])), area: area(poly[0]) });
}
const centroid = (ring) => { let x = 0, y = 0; for (const [a, b] of ring) { x += a; y += b; } return [r6(x / ring.length), r6(y / ring.length)]; };
const inFocus = (m) => inBox(centroid(m.ring));

const CAT = {
  clothing: "Fashion", shoes: "Shoes & Accessories", jewellery: "Jewellery", beauty: "Beauty & Health", health: "Beauty & Health",
  homeware: "Home", gifts: "Gifts & Books", books: "Gifts & Books", restaurant: "Food & Drink", cafe: "Food & Drink", bar: "Food & Drink",
  food_to_go: "Food & Drink", pub: "Food & Drink", venue: "Entertainment", gallery: "Entertainment", leisure: "Entertainment", music: "Entertainment",
};
const units = [], outlines = [], facilities = [], skipped = {};
const seen = new Set();
for (const m of merged) {
  const p = m.p;
  const level = LEVEL[p.floor_name];
  if (!level || !inFocus(m)) continue;
  if (p._layer === "indoor" && p.category === "room" && p.class !== "building" && p.class !== "restroom" && p.type !== "vacant" && p.name) {
    const key = `${p.name}|${level}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const category = CAT[p.type] ?? (p.class === "food_and_drink" ? "Food & Drink" : p.class === "retail" ? "Fashion" : "Services");
    units.push({ name: FIX_NAME[p.name.trim()] ?? p.name.trim(), category, level, polygon: m.ring, ...(p.url ? { url: p.url } : {}), ...(p.opening_times ? { hours: p.opening_times } : {}), lmType: p.type });
    continue;
  }
  if (p._layer === "indoor" && (p.class === "restroom" || p.type === "lift" || /baby/i.test(p.name || ""))) {
    const type = p.type === "lift" ? "lift" : /baby/i.test(p.name || "") ? "baby-change" : "toilets";
    const name = p.type === "lift" ? "Lift" : p.name || "Toilets";
    facilities.push({ type, name, level, point: centroid(m.ring) });
    continue;
  }
  if (p._layer === "indoor" && (p.type === "vacant" || ["floor", "corridor", "vista", "back_of_house", "stairs", "steps"].includes(p.type))) {
    outlines.push({ level, kind: p.type === "back_of_house" || p.type === "vacant" ? "building" : "mall", polygon: m.ring, ...(m.holes.length ? { holes: m.holes } : {}) });
    continue;
  }
  if (p._layer === "outdoor" && p.category === "object" && p.type === "water_feature") { outlines.push({ level, kind: "water", polygon: m.ring }); continue; }
  skipped[`${p._layer}|${p.category}|${p.type}`] = (skipped[`${p._layer}|${p.category}|${p.type}`] || 0) + 1;
}
// Merge duplicate toilets of one type at one spot.
const fac = [];
for (const f of facilities) if (!fac.some((g) => g.type === f.type && g.level === f.level && Math.hypot((g.point[0] - f.point[0]) * 69000, (g.point[1] - f.point[1]) * 111000) < 8)) fac.push(f);

// ---- OSM context: buildings with heights, water, roads, parks ----
const geom = (e) => (e.geometry || []).map((g) => [r6(g.lon), r6(g.lat)]);
const H = (t) => {
  if (t.height) return parseFloat(t.height);
  if (t["building:levels"]) return parseFloat(t["building:levels"]) * 3.6 + 1.5;
  return null;
};
const buildings = [];
for (const e of osm) {
  const t = e.tags || {};
  if (e.type !== "way" || !(t.building || t["building:part"]) || !e.geometry) continue;
  const ring = geom(e);
  if (!ring.some(inBox)) continue;
  buildings.push({ osm: e.id, ...(t.name ? { name: t.name } : {}), kind: t.building || t["building:part"], height: H(t), minHeight: t.min_height ? parseFloat(t.min_height) : 0, roof: t["roof:shape"] || null, polygon: ring });
}
const water = osm.filter((e) => e.type === "way" && e.tags?.natural === "water" && e.geometry && geom(e).some(inBox)).map((e) => ({ level: "L1", kind: "water", polygon: geom(e) }));
const parks = osm.filter((e) => e.type === "way" && (e.tags?.leisure === "park" || e.tags?.leisure === "garden" || e.tags?.landuse === "grass") && e.geometry && geom(e).some(inBox)).map((e) => ({ name: e.tags.name, polygon: geom(e) }));
const KIND = { primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", living_street: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = e.tags || {};
  const kind = KIND[t.highway];
  if (e.type !== "way" || !kind || !e.geometry || t.area === "yes") continue;
  const line = geom(e);
  if (!line.some(inRBox)) continue;
  if (kind === "path" && !t.name && !t.bridge) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind: /towpath/i.test(t.name || "") ? "towpath" : kind, line, ...(t.bridge && t.bridge !== "no" ? { bridge: true } : {}) });
}
const rail = osm.filter((e) => e.type === "way" && e.tags?.railway === "rail" && e.geometry && geom(e).some(inRBox)).map((e) => ({ line: geom(e) }));

const data = {
  slug: "coal-drops-yard",
  name: "Coal Drops Yard",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "King's Cross estate map (Living Map)", url: "https://map.kingscross.co.uk/" },
    { label: "OpenStreetMap", url: "https://www.openstreetmap.org/copyright" },
  ],
  levels: [
    { id: "L1", name: "Yard level", order: 0 },
    { id: "L2", name: "Upper level", order: 1 },
    { id: "L3", name: "Kissing Roofs", order: 2 },
  ],
  outlines: [...outlines],
  units, facilities: fac,
  context: {
    source: "© OpenStreetMap contributors", roads, rail,
    buildings, parks,
    labels: [],
  },
};
fs.writeFileSync(OUT, JSON.stringify(data));
console.log({ units: units.length, byLevel: units.reduce((a, u) => ((a[u.level] = (a[u.level] || 0) + 1), a), {}), outlines: outlines.length, water: water.length, facilities: fac.length, buildings: buildings.length, withHeight: buildings.filter((b) => b.height).length, roads: roads.length, parks: parks.length });
console.log("skipped", skipped);
console.log("categories", units.reduce((a, u) => ((a[u.lmType] = (a[u.lmType] || 0) + 1), a), {}));
