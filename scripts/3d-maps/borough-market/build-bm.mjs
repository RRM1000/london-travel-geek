// Build data/3d-maps/borough-market.json from the OpenStreetMap extract (osm-bm.json) and the market's
// own trader pages (traders-bm.json). The market's three areas, the streets round it, the railway
// viaducts over it, Southwark Cathedral, the buildings with their heights, and the trader units:
// every named shop, stall, café and pub OpenStreetMap places in and round the market. The guide's picks
// are placed only from a source (an OSM node at the right address, or the pin in the market's own
// "Get directions" link); a pick the sources disagree on, or place only to an area, goes in unplaced.
// Run from the folder holding the extracts.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/borough-market.json";
const osm = JSON.parse(fs.readFileSync("osm-bm.json", "utf8")).elements;
const traders = JSON.parse(fs.readFileSync("traders-bm.json", "utf8"));
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : null);
const byId = (id) => osm.find((e) => e.id === id);

// Drawn area: the market and a block or two round it, Clink Street to Southwark Street.
const BOX = { w: -0.0945, e: -0.0870, s: 51.5040, n: 51.5078 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
// Units: the market and the streets that edge it (Stoney, Park, Bedale, Cathedral, Winchester Walk,
// the market end of Southwark Street and Borough High Street).
const UBOX = { w: -0.0925, e: -0.0888, s: 51.5047, n: 51.5068 };
const inUBox = ([x, y]) => x >= UBOX.w && x <= UBOX.e && y >= UBOX.s && y <= UBOX.n;
const market = ring(byId(24282400));

const CAT = (t, inMarket) => {
  const a = t.amenity, s = t.shop;
  // A stall: inside the market, with no street number and no chain brand (LEON and % Arabica are shops on its edge).
  const inside = inMarket && !t.brand && !/^\d/.test(t["addr:housenumber"] || "");
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "food_court", "ice_cream"].includes(a)) return inside && ["fast_food", "cafe"].includes(a) ? "Market Stall" : "Food & Drink";
  if (s && ["butcher", "cheese", "greengrocer", "bakery", "deli", "seafood", "spices", "tea", "coffee", "alcohol", "wine", "chocolate", "confectionery", "pastry", "food", "supermarket", "convenience"].includes(s)) return inside ? "Market Stall" : "Groceries";
  if (["cinema", "theatre", "arts_centre", "nightclub"].includes(a)) return "Entertainment";
  if (s && ["clothes", "shoes", "bag", "jewelry", "boutique"].includes(s)) return "Fashion";
  if (s && ["cosmetics", "beauty", "hairdresser", "optician", "perfumery"].includes(s)) return "Beauty & Health";
  if (s && ["houseware", "appliance", "kitchen", "interior_decoration"].includes(s)) return "Home";
  if (s && ["books", "gift", "stationery", "art"].includes(s)) return "Gifts & Books";
  return null;
};

// ---- the guide's picks ----
// name: guide heading. osm: the OSM element that places it, checked against the market's address
// for the trader. pin: the trader page's own directions pin. building: the OSM footprint at that address.
const PICKS = [
  { name: "JUMA", pin: true },
  { name: "The Black Pig", osm: 9764354230 },
  { name: "Horn OK Please", osm: 9764354231, unit: "Unit 55, Jubilee Place" },
  { name: "Shuk", osm: 9764354229 },
  { name: "La Tua Pasta", osm: 11413568269, unit: "3 Rochester Walk" },
  { name: "Kappacasein", osm: 11295320803, unit: "1 Stoney Street", category: "Food & Drink" },
  { name: "Richard Haward's Oysters", pin: true },
  { name: "Porteña", osm: 6557948390, unit: "7A Stoney Street", category: "Food & Drink" },
  { name: "Bread Ahead", osm: 9550749413, unit: "Cathedral Street" },
  { name: "Monmouth Coffee Company", osm: 14181043726, building: 82770825, unit: "2 Park Street", category: "Food & Drink" },
  { name: "Neal's Yard Dairy", osm: 14181043725, building: 82770868, unit: "8 Park Street", category: "Groceries" },
  { name: "Gelateria 3Bis", osm: 5960124885, building: 82770926, unit: "4 Park Street", category: "Food & Drink" },
  { name: "Padella", osm: 14181043755, building: 82770904, unit: "6 Southwark Street", url: "https://www.padella.co/borough-market/", category: "Food & Drink" },
];
const UNPLACED = [
  { name: "Gujarati Rasoi", reason: "Trader page gives Borough Market Kitchen only; no OSM node" },
  { name: "Mei Mei", reason: "Trader page gives Unit 52 Rochester Walk, no pin; no OSM node" },
  { name: "Gourmet Goat", reason: "Trader page gives Rochester Walk only; no OSM node" },
  { name: "The Ginger Pig", reason: "Trader page says Three Crown Square; the OSM node sits at Cathedral Street by Winchester Walk" },
  { name: "Furness Fish Markets", reason: "Trader page gives Three Crown Square only; no OSM node" },
  { name: "The Colombian Coffee Company", reason: "Trader page gives Green Market, Green Dragon Court only; no OSM node" },
];
// OSM nodes that are a pick under another spelling, or that would contradict a pick: left out of the units.
const SKIP_OSM = new Set([13665646119 /* Ginger Pig: conflicts with the trader page */, 10110391434 /* "Monmouth" bakery node beside the Park Street shop */, 247956786 /* Bread Ahead at the cathedral café, not the market */]);
const RENAME = { "Gelateria 3 Bis": "Gelateria 3Bis", "Kappacasein Dairy": "Kappacasein", "Shuk;": "Shuk", "The Anchor": "The Anchor Bankside", "Spice  Mountain": "Spice Mountain" };

const units = [];
const pickIds = new Set();
for (const p of PICKS) {
  const tr = traders[p.name];
  let point, src;
  if (p.pin) { point = tr?.pin; src = "borough-market-directions"; }
  else { const e = byId(p.osm); point = ptOf(e); src = "osm"; pickIds.add(p.osm); }
  if (!point) throw new Error("no position for " + p.name);
  const b = p.building ? byId(p.building) : null;
  units.push({
    name: p.name,
    category: p.category || "Market Stall",
    level: "L0",
    ...(p.unit ? { unit: p.unit } : tr?.location ? { unit: tr.location } : {}),
    ...(b ? { polygon: ring(b) } : {}),
    point,
    url: p.url || tr.url,
    positionSource: src,
  });
}
for (const e of osm) {
  const t = T(e);
  if (!t.name || pickIds.has(e.id) || SKIP_OSM.has(e.id)) continue;
  const p = ptOf(e);
  if (!p || !inUBox(p)) continue;
  const inside = inRing(p, market);
  const cat = CAT(t, inside);
  if (!cat) continue;
  const name = RENAME[t.name] ?? t.name.trim();
  if (units.some((u) => u.name.toLowerCase() === name.toLowerCase() && M(u.point, p) < 60)) continue;
  units.push({
    name,
    category: cat,
    level: "L0",
    ...(t["addr:housenumber"] && t["addr:street"] && !/Borough Market/.test(t["addr:housenumber"]) ? { unit: `${t["addr:housenumber"]} ${t["addr:street"]}` } : {}),
    point: p,
    ...(t.website || t["contact:website"] ? { url: t.website || t["contact:website"] } : {}),
    positionSource: "osm",
  });
}

// ---- one street level, no ground outline: a slab over the market would hide the viaducts crossing it ----
const levels = [{ id: "L0", name: "Street level", order: 0, elevation: 0 }];
const outlines = [];

// ---- facilities ----
const facilities = [];
for (const e of osm) {
  const t = T(e), p = ptOf(e);
  if (!p || !inUBox(p) || t.amenity !== "toilets") continue;
  if (facilities.some((f) => M(f.point, p) < 25)) continue;
  facilities.push({ type: "toilets", name: inRing(p, market) || M(p, market[0]) < 200 ? "Market toilets" : "Toilets", level: "L0", point: p });
}
const lbu = byId(5182456569);
facilities.push({ type: "station", name: "London Bridge (Underground, Borough High Street entrance)", level: "L0", point: ptOf(lbu) });

// ---- context: streets, railway, buildings, labels ----
const KIND = { trunk: "main", primary: "main", primary_link: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.tunnel === "building_passage" || t.indoor || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  if ((kind === "path" || kind === "lane") && !t.name) continue;
  if (t.footway === "sidewalk" || t.footway === "crossing") continue;
  // Market lanes are walked, not driven: draw the named alleys as pedestrian ways so their names show.
  const k = ["Rochester Walk", "Green Dragon Court", "Winchester Square"].includes(t.name) ? "pedestrian" : kind;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind: k, line });
}
const rail = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.railway !== "rail") continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  rail.push({ line, bridge: !!t.bridge && t.bridge !== "no" });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 10 : l * 3.4 + (parseFloat(t["roof:levels"]) || 0) * 2; };
const parts = osm.filter((e) => e.type === "way" && e.geometry && T(e)["building:part"] && T(e)["building:part"] !== "no").map((e) => cen(ring(e)));
const buildings = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || (t["building:part"] && t["building:part"] !== "no"))) continue;
  if (t.building === "roof" || t.location === "underground" || t.man_made === "ship") continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  // An outline drawn as parts (the cathedral) is left to its parts.
  if (t.building && !t.height && parts.filter((p) => inRing(p, r)).length >= 3) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  const isCathedral = e.id === 26183417 || (t["building:part"] && inRing(cen(r), ring(byId(26183417))));
  buildings.push({
    ...(t.name ? { name: t.name } : {}),
    height: Math.round(Math.max(H(t), base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r,
    ...(t["building:colour"] ? { colour: t["building:colour"] } : {}),
    ...(t["building:material"] ? { material: t["building:material"] } : isCathedral ? { material: "stone" } : {}),
    ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}),
  });
}
// The market's iron-and-glass roof over Three Crown Square and the Stoney Street hall: drawn see-through
// so the stalls under it show. Its height (about 12 m to the ridge) is an estimate from photos.
buildings.push({ name: "Borough Market roof", polygon: ring(byId(82770861)), height: 12, base: 5, material: "glass", seeThrough: true });
// The railway viaducts over the market: OSM's bridge outlines, a deck about 8 to 11 m up (estimate).
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.man_made !== "bridge") continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  if (/London Bridge|Southwark Bridge|Cannon Street Railway Bridge/.test(t.name || "")) continue;
  buildings.push({ ...(t.name ? { name: t.name } : {}), polygon: r, height: 11, base: t["bridge:structure"] === "arch" ? 0 : 8, material: "brick", colour: "#7b5a48" });
}

const labels = [
  { text: "Borough Market Kitchen", kind: "area", point: [-0.09075, 51.50585] },
  { text: "Three Crown Square", kind: "area", point: [-0.09030, 51.50527] },
  { text: "Green Market", kind: "area", point: [-0.08985, 51.50578] },
  { text: "Southwark Cathedral", kind: "area", point: ptOf(byId(26183417)) },
  { text: "London Bridge station", kind: "station", point: ptOf(lbu) },
  { text: "River Thames", kind: "pointer", dir: "up", point: [-0.09060, 51.50755] },
  { text: "Bankside and Tate Modern", kind: "pointer", dir: "left", point: [-0.09420, 51.50660], href: "/articles/south-bank-area-guide/" },
];

const data = {
  slug: "borough-market",
  name: "Borough Market",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "Borough Market trader pages", url: "https://boroughmarket.org.uk/traders/" },
    { label: "Borough Market map", url: "https://boroughmarket.org.uk/visit-us/" },
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  ],
  allName: "3D view",
  streetLevel: "L0",
  facades: true,
  home: { centre: [-0.09040, 51.50560], span: 240, azimuth: 0 },
  levels,
  outlines,
  units,
  facilities,
  unplaced: UNPLACED.map((u) => ({ ...u, level: "L0" })),
  context: { source: "© OpenStreetMap contributors", roads, rail, buildings, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, picks: PICKS.length, unplaced: UNPLACED.length, byCat, facilities: facilities.length, roads: roads.length, rail: rail.length, buildings: buildings.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
