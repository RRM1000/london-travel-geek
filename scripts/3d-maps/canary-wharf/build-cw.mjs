// Build data/3d-maps/canary-wharf.json from the OpenStreetMap extract (osm-cw.json):
// towers with their real heights, the docks, streets and parks, the underground malls by level,
// and every named shop, restaurant and bar with its OSM level. Run from this folder.
import fs from "node:fs";
import { loadLivingMap, inRing } from "./lm-cw.mjs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/canary-wharf.json";
const osm = JSON.parse(fs.readFileSync("osm-cw.json", "utf8")).elements;
const T = (e) => e.tags || {};
const r7 = (n) => Math.round(n * 1e7) / 1e7;
const ring = (e) => (e.geometry || []).map((g) => [r7(g.lon), r7(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r7(x / n), r7(y / n)]; };

// The estate and West India Quay, the Ledger Building at its north-west corner.
const BOX = { w: -0.0275, e: -0.0110, s: 51.4995, n: 51.5085 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
const ptOf = (e) => (e.type === "node" ? [r7(e.lon), r7(e.lat)] : e.geometry ? cen(ring(e)) : e.center ? [r7(e.center.lon), r7(e.center.lat)] : null);

// OSM levels: "0;1", "-2,-1,0", "0-1" all take their first value. No level means street level.
const lvlOf = (t) => { const v = String(t.level ?? "0").split(/[;,]/)[0].trim(); const m = v.match(/^-?\d+/); return m ? parseInt(m[0], 10) : 0; };
const lvlsOf = (t) => [...new Set(String(t.level ?? "0").split(/[;,]/).map((v) => parseInt(v, 10)).filter((n) => !Number.isNaN(n)))];
const LID = (n) => (n === -0.5 ? "B1M" : n === 0.5 ? "LM" : n < 0 ? `B${-n}` : `L${n}`);

const CAT = (t) => {
  const a = t.amenity, s = t.shop, l = t.leisure;
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "food_court", "ice_cream", "biergarten"].includes(a)) return "Food & Drink";
  if (["cinema", "theatre", "arts_centre", "nightclub"].includes(a) || ["bowling_alley", "amusement_arcade", "escape_game"].includes(l)) return "Entertainment";
  if (["fitness_centre", "sports_centre"].includes(l)) return "Beauty & Health";
  if (["bank", "post_office", "bureau_de_change", "dentist", "doctors", "clinic", "pharmacy"].includes(a)) return a === "pharmacy" ? "Beauty & Health" : "Services";
  if (!s) return null;
  if (["clothes", "fashion", "boutique", "tailor"].includes(s)) return "Fashion";
  if (["shoes", "bag", "leather", "watches", "accessories"].includes(s)) return "Shoes & Accessories";
  if (["jewelry"].includes(s)) return "Jewellery";
  if (["cosmetics", "perfumery", "beauty", "hairdresser", "chemist", "optician", "hearing_aids", "massage", "nutrition_supplements", "medical_supply"].includes(s)) return "Beauty & Health";
  if (["mobile_phone", "electronics", "computer", "hifi", "camera"].includes(s)) return "Electronics";
  if (["supermarket", "convenience", "greengrocer", "bakery", "butcher", "deli", "wine", "alcohol", "confectionery", "chocolate", "tea", "coffee", "beverages", "pastry", "health_food", "food", "seafood", "cheese"].includes(s)) return "Groceries";
  if (["department_store", "variety_store"].includes(s)) return "Department Store";
  if (["sports", "outdoor", "bicycle"].includes(s)) return "Sports";
  if (["toys", "baby_goods"].includes(s)) return "Kids & Toys";
  if (["books", "gift", "stationery", "newsagent", "florist", "art", "music", "games"].includes(s)) return "Gifts & Books";
  if (["furniture", "interior_decoration", "houseware", "kitchen", "bed", "lighting", "doityourself", "hardware"].includes(s)) return "Home";
  return "Services";
};

// ---- units ----
const units = [], used = new Set([0]);
const seen = new Set();
for (const e of osm) {
  const t = T(e);
  if (!t.name) continue;
  const cat = CAT(t);
  if (!cat) continue;
  const p = ptOf(e);
  if (!p || !inBox(p)) continue;
  const lv = lvlOf(t);
  const key = `${t.name}|${lv}`;
  if (seen.has(key)) continue;
  seen.add(key);
  used.add(lv);
  const r = e.type === "way" ? ring(e) : null;
  units.push({
    name: t.name.trim(),
    category: cat,
    level: LID(lv),
    ...(r && closed(r) ? { polygon: r } : {}),
    point: p,
    ...(t.website ? { url: t.website } : {}),
    ...(t.opening_hours ? { hours: t.opening_hours } : {}),
    positionSource: "osm",
  });
}

// ---- mall concourses and indoor areas, on every level they span ----
const outlines = [];
for (const e of osm) {
  const t = T(e);
  if (!["yes", "corridor", "area"].includes(t.indoor) || e.type !== "way") continue;
  const r = ring(e);
  if (!closed(r) || !inBox(cen(r))) continue;
  for (const lv of lvlsOf(t)) { used.add(lv); outlines.push({ level: LID(lv), kind: "mall", polygon: r }); }
}
// ---- the estate's own map replaces OSM inside the estate ----
// Inside the estate's regions, shops, concourses, toilets and lifts come from the estate map, with
// their real outlines and levels. OSM keeps what lies outside them, such as West India Quay.
const lm = loadLivingMap("lm-cw.json", inBox);
const insideEstate = (p) => lm.regions.some((r) => inRing(p, r));
// The estate's names that readers would not search for.
const RENAME = { "MMy Wood Wharf": "Mercato Metropolitano Wood Wharf" };
for (const u of lm.units) if (RENAME[u.name]) u.name = RENAME[u.name];
const norm = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const lmNames = new Set(lm.units.map((u) => norm(u.name)));
// West India Quay sits inside the estate's boundary, but the estate map holds almost none of its
// bars and restaurants. There OSM keeps any unit that is not inside (or right on top of) an estate unit.
const WIQ = (p) => p[1] > 51.5066 && p[0] < -0.0205;
const near = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300) < 12;
const lmNear = (p) => lm.units.some((l) => (l.polygon && inRing(p, l.polygon)) || (l.point && near(l.point, p)));
const osmKept = units.filter((u) => !lmNames.has(norm(u.name)) && (!insideEstate(u.point) || (WIQ(u.point) && !lmNear(u.point))));
const osmDropped = units.length - osmKept.length;
units.length = 0;
units.push(...lm.units, ...osmKept);
const osmMalls = outlines.filter((o) => o.kind === "mall" && !insideEstate(cen(o.polygon)));
outlines.length = 0;
outlines.push(...lm.outlines, ...osmMalls);
used.clear(); used.add(0);
for (const n of lm.used) used.add(n);
const idToN = (id) => (id === "B1M" ? -0.5 : id === "LM" ? 0.5 : id[0] === "B" ? -Number(id.slice(1)) : Number(id.slice(1)));
for (const u of osmKept) used.add(idToN(u.level));
console.log({ estateUnits: lm.units.length, withOutline: lm.units.filter((u) => u.polygon).length, osmKept: osmKept.length, osmDropped });

const levelNums = [...used].sort((a, b) => a - b);
const LEVEL_NAME = (n) => (n === 0 ? "Street and plaza level" : n === -0.5 ? "Mall level -1M" : n === 0.5 ? "Mezzanine" : n < 0 ? `Mall level ${n}` : `Level ${n}`);
const levels = levelNums.map((n) => ({ id: LID(n), name: LEVEL_NAME(n), order: n, elevation: n * 5, ...(n < 0 ? { underground: true } : {}) }));

// Docks on every level, so the water reads whichever floor you are on.
const water = osm.filter((e) => e.type === "way" && T(e).natural === "water" && e.geometry && closed(ring(e)) && ring(e).some(inBox));
const waterRel = osm.filter((e) => e.type === "relation" && T(e).natural === "water");
for (const rel of waterRel) for (const m of rel.members || []) if (m.role === "outer" && m.geometry) {
  const r = m.geometry.map((g) => [r7(g.lon), r7(g.lat)]);
  if (closed(r) && r.some(inBox)) water.push({ geometry: m.geometry, tags: rel.tags, synthetic: true });
}
for (const w of water) for (const n of levelNums) outlines.unshift({ level: LID(n), kind: "water", polygon: ring(w) });

// ---- facilities ----
const facilities = [];
for (const e of osm) {
  const t = T(e), p = ptOf(e);
  if (!p || !inBox(p)) continue;
  const lv = LID(lvlOf(t));
  if (t.amenity === "toilets") facilities.push({ type: "toilets", name: t.name || "Toilets", level: lv, point: p });
  else if (t.amenity === "atm") facilities.push({ type: "atm", name: t.operator || t.name || "Cash machine", level: lv, point: p });
  else if (t.highway === "elevator") facilities.push({ type: "lift", name: "Lift", level: lv, point: p });
  else if (t.railway === "subway_entrance" || (t.railway === "train_station_entrance")) facilities.push({ type: "entrance", name: t.name || "Station entrance", level: lv, point: p });
}
// Inside the estate, toilets, lifts and cash machines come from the estate map.
for (let i = facilities.length - 1; i >= 0; i--) if (insideEstate(facilities[i].point) && ["toilets", "lift", "atm"].includes(facilities[i].type)) facilities.splice(i, 1);
facilities.push(...lm.facilities.filter((f) => levelNums.includes(idToN(f.level))));
// One marker per station, on every level.
const stations = new Map();
for (const e of osm) {
  const t = T(e);
  if (e.type !== "node" || !(t.railway === "station" || (t.public_transport === "station" && t.railway))) continue;
  const p = ptOf(e); if (!inBox(p)) continue;
  // Three stations share the name Canary Wharf, so every station carries its line.
  const line = t.network === "Elizabeth line" ? "Elizabeth line" : t.network === "London Underground" ? `${t.line || "Underground"} line` : /Docklands/.test(t.network || "") ? "DLR" : "";
  const name = line ? `${t.name} (${line})` : t.name;
  if (!stations.has(name)) stations.set(name, p);
}
// Stations sit on the street level only, so search lists each one once, with its line beside the marker.
const stationLabels = [];
for (const [name, p] of stations) {
  facilities.push({ type: "station", name, level: "L0", point: p });
  stationLabels.push({ text: name, kind: "station", point: [p[0], r7(p[1] - 0.00012)] });
}

// ---- context: streets, towers, parks, labels ----
const KIND = { primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || (t.level && lvlOf(t) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  const bridge = !!t.bridge && t.bridge !== "no";
  if ((kind === "path" || kind === "lane") && !t.name && !bridge) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line, ...(bridge ? { bridge: true } : {}) });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 12 : l * 3.6; };
const buildings = [];
const partOwners = new Set();
for (const e of osm) if (e.type === "way" && T(e)["building:part"] && e.geometry) partOwners.add(cen(ring(e)).join());
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0 && t.location !== "surface")) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.6;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.max(H(t), base + 3), base, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
// The Crossrail Place roof garden sits on top of the building, so a ground-level park would be hidden
// under it: colour the roof green instead.
{
  const rg = osm.find((e) => T(e).name === "Crossrail Place Roof Garden" && e.geometry);
  if (rg) {
    const gr = ring(rg);
    let n = 0;
    for (const b of buildings) if (gr.some((p) => inRing(p, b.polygon)) || b.polygon.some((p) => inRing(p, gr))) { b.roof = "#6fae5a"; n++; }
    console.log("roof garden roofs:", n);
  } else console.log("no roof garden polygon");
}
// A building outline with parts inside it draws twice; keep the parts and drop the shell where OSM marks it.
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}
const named = (n) => osm.find((e) => T(e).name === n && (e.geometry || e.type === "node"));
const at = (n) => { const e = named(n); return e ? ptOf(e) : null; };
const labels = [...stationLabels];
const L = (text, kind, name, extra = {}) => { const p = Array.isArray(name) ? name : at(name); if (p) labels.push({ text, kind, point: p, ...extra }); else console.log("no label point:", name); };
L("Canada Place", "area", "Canada Place");
L("Cabot Place", "area", "Cabot Place Mall");
L("Jubilee Place", "area", "Jubilee Place");
L("Crossrail Place", "area", "Crossrail Place");
L("West India Quay", "area", "The Ledger Building");
L("Canada Square Park", "park", "Canada Square Park");
L("Jubilee Park", "park", "Jubilee Park");
L("Crossrail Place Roof Garden", "park", "Crossrail Place Roof Garden");
for (const w of water) { const n = T(w).name; if (n && !labels.some((l) => l.text === n)) labels.push({ text: n, kind: "water", point: cen(ring(w)) }); }

const data = {
  slug: "canary-wharf",
  name: "Canary Wharf",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "Canary Wharf estate map (Living Map)", url: "https://map.canarywharf.com/" },
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  ],
  allName: "3D view",
  streetLevel: "L0",
  facades: true,
  levels,
  outlines,
  units,
  facilities,
  unplaced: [],
  context: { source: "© OpenStreetMap contributors", roads, buildings, parks, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byLevel = units.reduce((a, u) => ((a[u.level] = (a[u.level] || 0) + 1), a), {});
console.log({ levels: levels.map((l) => l.id), units: units.length, byLevel, malls: outlines.filter((o) => o.kind === "mall").length, water: water.length, facilities: facilities.length, stations: [...stations.keys()], roads: roads.length, buildings: buildings.length, tallest: buildings.sort((a, b) => b.height - a.height).slice(0, 4).map((b) => `${b.name || "?"} ${b.height}`), parks: parks.length, labels: labels.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
