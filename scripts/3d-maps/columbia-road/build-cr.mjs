// Build data/3d-maps/columbia-road.json from the OpenStreetMap extract (osm-cr.json) and the
// traders' own shop directory (directory-cr.json). Columbia Road from Ravenscroft Street to Barnet
// Grove, Ezra Street and its courtyard, the strip where the Sunday flower stalls stand (OSM's
// surveyed marketplace area), and the streets up to Hackney Road. Everything sits on one street
// level. Run from the folder holding the extracts.
//
// A shop goes on the map at its OSM shop node or building. A directory shop is matched to OSM by
// name, then by street address; one with no OSM match goes in `unplaced`, never at a guessed spot.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/columbia-road.json";
const osm = JSON.parse(fs.readFileSync("osm-cr.json", "utf8")).elements;
const dir = JSON.parse(fs.readFileSync("directory-cr.json", "utf8"));
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : e.bounds ? [r6((e.bounds.minlon + e.bounds.maxlon) / 2), r6((e.bounds.minlat + e.bounds.maxlat) / 2)] : null);
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);

const BOX = { w: -0.0785, e: -0.0630, s: 51.5268, n: 51.5332 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;

const CAT = (t) => {
  const a = t.amenity, s = t.shop, c = t.craft;
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream"].includes(a) || s === "bakery") return "Food & Drink";
  if (a === "pharmacy" || ["cosmetics", "perfumery", "beauty", "hairdresser", "chemist", "barber"].includes(s)) return "Beauty & Health";
  if (["clothes", "fashion", "boutique", "shoes", "bag"].includes(s)) return "Fashion";
  if (["jewelry", "watches"].includes(s)) return "Jewellery";
  if (["supermarket", "convenience", "greengrocer", "butcher", "deli", "wine", "alcohol", "cheese", "coffee", "pastry", "food"].includes(s)) return "Groceries";
  if (["florist", "garden_centre", "houseware", "interior_decoration", "furniture", "pottery", "ceramic_tiles", "tiles", "antiques", "bed", "flooring", "pet"].includes(s) || c === "pottery") return "Home";
  if (["books", "gift", "stationery", "newsagent", "art", "music", "games", "toys", "second_hand", "vintage"].includes(s)) return "Gifts & Books";
  if (s || c) return "Services";
  return null;
};
// The directory's own categories (columbiaroad.info) for shops OSM tags as plain shop=yes.
const CAT_BY_NAME = { Glitterati: "Fashion", "In Habit": "Home", Epitome: "Fashion", Straw: "Home", "J. H. Lee": "Services" };

// Our guide's headings, so the picks join. Directory or OSM name -> heading.
const RENAME = {
  "Angela Flanders Perfumery": "Angela Flanders",
  Campania: "Campania & Jones",
  "Lily Vanilli Bakery": "Lily Vanilli",
  "Pavillion Bakery": "Pavilion Bakery",
  "Lupo’s": "Lupo's",
  "The Nelsons Head": "The Nelson's Head",
  "The Nelson's": "The Nelson's Head",
  "Bob & Blossom": "Bob and Blossom",
  "Jump like Alice": "Jump Like Alice",
  "Cake Hole Cafe / Vintage Heaven": "Vintage Heaven & Cake Hole Cafe",
  "Bird Cage": "The Birdcage",
  "The Red Mud Hut": "Red Mud Hut",
  "H.M. Jones": "H M Jones",
};
// Where the directory and OSM name different businesses at one address, the guide's pick keeps the
// directory's name (it is the trader listing); otherwise OSM's surveyed name stands.
const KEEP_DIRECTORY_NAME = new Set(["Columbia Road Pottery"]);
const norm = (s) => s.toLowerCase().replace(/[’']/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();
const nameKey = (s) => norm(RENAME[s] ?? s).replace(/^the /, "").replace(/ (bakery|perfumery|living|coffee|hair|barbers|antiques|colombian coffee roasters|vintage)$/, "");
const num = (t) => (t["addr:housenumber"] || "").toUpperCase();
const street = (t) => t["addr:street"] || "";

// OSM businesses on the market's streets
const STREETS = /^(Columbia Road|Ezra Street|Horatio Street)$/;
const biz = osm.filter((e) => { const t = T(e); return t.name && (t.shop || t.craft || ["restaurant", "cafe", "fast_food", "bar", "pub", "pharmacy"].includes(t.amenity)) && STREETS.test(street(t)); });

const units = [], unplaced = [], used = new Set();
const add = (name, e, extra = {}) => {
  const t = T(e);
  const cat = CAT_BY_NAME[T(e).name] ?? CAT(t) ?? "Services";
  const addr = num(t) ? `${num(t)} ${street(t)}` : street(t);
  units.push({ name, category: cat, level: "L0", ...(addr ? { unit: addr } : {}), point: ptOf(e), ...extra, positionSource: "osm" });
  used.add(e.id);
};
for (const d of dir) {
  if (/^Text X/.test(d.name)) continue;
  const name = RENAME[d.name] ?? d.name;
  let e = biz.find((b) => !used.has(b.id) && nameKey(T(b).name) === nameKey(d.name));
  if (!e && d.number) {
    const st = d.street === "Ezra Street Yard" ? "Ezra Street" : d.street;
    const atAddr = biz.find((b) => !used.has(b.id) && street(T(b)) === st && num(T(b)) === d.number);
    if (atAddr && KEEP_DIRECTORY_NAME.has(name)) e = atAddr;
    else if (atAddr) { unplaced.push({ name, level: "L0", unit: `${d.number} ${d.street}`, reason: `OSM names ${T(atAddr).name} at this address` }); continue; }
  }
  if (!e) { unplaced.push({ name, level: "L0", ...(d.number ? { unit: `${d.number} ${d.street}` } : {}), reason: "No OSM shop or building at this address" }); continue; }
  add(name, e, { url: d.url });
}
// OSM businesses the directory does not list
for (const e of biz) {
  if (used.has(e.id)) continue;
  const t = T(e);
  add(RENAME[t.name] ?? t.name, e, t.website ? { url: t.website } : {});
}
// The directory lists The Birdcage twice; one entry is an empty template.
for (let i = unplaced.length - 1; i >= 0; i--) if (units.some((u) => u.name === unplaced[i].name)) unplaced.splice(i, 1);
units.forEach((u) => { if (u.unit === "18 Ezra Street") u.unit = "Unit 6, The Courtyard, Ezra Street"; });

const levels = [{ id: "L0", name: "Street level", order: 0, elevation: 0 }];

// The Sunday stall strip: OSM's surveyed marketplace area for the flower market.
const market = osm.find((e) => T(e).amenity === "marketplace" && /Columbia Road/.test(T(e).name || ""));
const outlines = market ? [{ level: "L0", kind: "open", polygon: ring(market) }] : [];
// The stalls themselves, drawn as one strip so readers can find and click them.
if (market) units.unshift({ name: "Sunday flower stalls", category: "Market Stall", level: "L0", polygon: ring(market), point: cen(ring(market)), url: "https://columbiaroadmarket.co.uk/", note: "Sundays only, 8am to about 2pm. Traders set up from 5.30am.", positionSource: "osm" });

// ---- facilities ----
const facilities = [];
for (const e of osm) {
  const t = T(e);
  if (e.type === "node" && t.railway === "station" && inBox(ptOf(e))) facilities.push({ type: "station", name: t.name, level: "L0", point: ptOf(e) });
}

// ---- context ----
const KIND = { trunk: "main", primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", living_street: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  if ((kind === "path" || kind === "lane") && !t.name) continue;
  if (kind === "path" && t.footway === "sidewalk") continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line });
}
const rail = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.railway !== "rail" || t.tunnel === "yes") continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  rail.push({ line, ...(t.bridge && t.bridge !== "no" ? { bridge: true } : {}) });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 10 : l * 3.2 + (parseFloat(t["roof:levels"]) || 0) * 2.5; };
const buildings = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.2;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.round(Math.max(H(t), base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}
const named = (n, f = () => true) => osm.find((e) => T(e).name === n && f(e) && (e.geometry || e.bounds || e.type === "node"));
const labels = [];
for (const f of facilities) labels.push({ text: f.name, kind: "station", point: [f.point[0], r6(f.point[1] - 0.00012)] });
// Street names sit on the stretch of each street nearest the market.
const mc = market ? cen(ring(market)) : [-0.0694, 51.5292];
for (const n of ["Columbia Road", "Ezra Street", "Ravenscroft Street", "Barnet Grove"]) {
  const ways = osm.filter((x) => T(x).name === n && ["residential", "unclassified", "pedestrian"].includes(T(x).highway) && x.geometry);
  // Columbia Road is named north-east of the stalls, so the two do not sit on each other; the side
  // streets 45 m up from their junction with it, so the name is clearly on the side street.
  const ref = n === "Columbia Road" && market ? [ring(market)[2][0] + 0.0005, ring(market)[2][1] + 0.0003] : mc;
  const pts = ways.flatMap((w) => ring(w));
  const d0 = Math.min(...pts.map((p) => M(p, ref)));
  const want = n === "Columbia Road" ? d0 : d0 + 45;
  let best = null;
  for (const p of pts) if (!best || Math.abs(M(p, ref) - want) < Math.abs(M(best, ref) - want)) best = p;
  // Ezra Street is short and joins Columbia Road beside the stalls: name it halfway along instead.
  if (n === "Ezra Street" && ways.length) { const r = ring(ways[0]); best = r[Math.floor(r.length / 2)]; }
  if (best) labels.push({ text: n, kind: "area", point: best, view: "levels" });
}
for (const [text, n] of [["Ravenscroft Park", "Ravenscroft Park"], ["Columbia Market Nursery School", null]]) {
  if (!n) continue;
  const e = named(n); if (e) labels.push({ text, kind: "park", point: ptOf(e) });
}
// Brick Lane is a 15-minute walk south, past Arnold Circus (the guide's own route).
labels.push({ text: "Brick Lane, 15 min walk", kind: "pointer", dir: "down-left", point: [-0.0752, 51.5272] });

const data = {
  slug: "columbia-road",
  name: "Columbia Road Flower Market",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "Columbia Road shop directory", url: "https://columbiaroad.info/shops/" },
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  ],
  allName: "3D view",
  streetLevel: "L0",
  facades: true,
  home: { centre: market ? cen(ring(market)) : [-0.0694, 51.5292], span: 300, azimuth: 0 },
  levels,
  outlines,
  units,
  facilities,
  unplaced,
  context: { source: "© OpenStreetMap contributors", roads, rail, buildings, parks, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, byCat, unplaced: unplaced.map((u) => `${u.name} (${u.reason})`), facilities: facilities.length, roads: roads.length, rail: rail.length, buildings: buildings.length, parks: parks.length, labels: labels.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
