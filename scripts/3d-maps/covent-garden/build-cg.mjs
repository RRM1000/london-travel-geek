// Build data/3d-maps/covent-garden.json.
// Shops and restaurants: the estate's own map (mappedin/, from mappedin-cg.mjs), each with its real
// outline, in the Market Building, its lower courtyard and the streets round it as far as Seven Dials.
// Everything else from OpenStreetMap (osm-cg.json, from osm-cg.mjs): buildings with their heights,
// streets, the Tube stations and their entrances, toilets, and named places the estate map leaves out.
// Run from this folder.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/covent-garden.json";
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const osm = J("osm-cg.json").elements;
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : e.bounds ? [r6((e.bounds.minlon + e.bounds.maxlon) / 2), r6((e.bounds.minlat + e.bounds.maxlat) / 2)] : null);

// Leicester Square to Drury Lane, the Strand to Seven Dials.
const BOX = { w: -0.1305, e: -0.1190, s: 51.5088, n: 51.5156 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;

// ---- the estate's own map ----
const MI = "mappedin/";
const FLOOR = {}; // Mappedin floor id -> our level
for (const f of J(MI + "floor.geojson").features) FLOOR[f.properties.id] = f.properties.name === "Basement" ? "LG" : "G";
const spaces = {};
for (const f of fs.readdirSync(MI + "space")) for (const s of J(MI + "space/" + f).features) spaces[s.properties.id] = s;
const locs = J(MI + "enterprise/locations.json");
const cats = J(MI + "enterprise/categories.json");
const catsOf = (id) => cats.filter((c) => c.locations.includes(id)).map((c) => c.name);
const polyOf = (s) => (s.geometry.type === "Polygon" ? s.geometry.coordinates[0].map(([x, y]) => [r6(x), r6(y)]) : null);
const centreOf = (s) => (s.properties.center ? s.properties.center.map(r6) : s.geometry.type === "Point" ? s.geometry.coordinates.map(r6) : cen(polyOf(s)));

// Names as the places themselves spell them.
const RENAME = {
  "Guiness Open Gate Brewery": "Guinness Open Gate Brewery",
  "St Paul's Church and Courtyard": "St Paul's Church",
  "Royal Ballet & Opera": "Royal Opera House",
  "Jubilee Hall Market": "Jubilee Market",
};
const NOTES = {
  "St Paul's Church": "The Actors' Church, free to enter, with a walled garden behind it.",
  "Royal Opera House": "Home of the Royal Ballet and Opera. Bar Cicoria, the fifth-floor terrace bar over the Piazza, needs no ticket.",
  "The Apple Market": "Craft stalls inside the Market Building; antiques on Mondays.",
  "Jubilee Market": "Market hall on the south side of the Piazza; antiques and collectables on Mondays.",
};
const NAME_CAT = {
  "St Paul's Church": "Sights", "London Transport Museum": "Sights", "Royal Opera House": "Sights",
  "The Apple Market": "Market Stall", "Jubilee Market": "Market Stall", "Seven Dials Market": "Food & Drink",
  "Benjamin Pollock's Toyshop": "Kids & Toys", "Stanfords": "Gifts & Books", "Neal's Yard Dairy": "Groceries",
  "Guinness Open Gate Brewery": "Food & Drink", "Tesco": "Groceries",
};
const category = (l, name) => {
  if (NAME_CAT[name]) return NAME_CAT[name];
  const c = catsOf(l.id), t = new Set((l.tags || []).flatMap((x) => x.split(/[;,]/)).map((x) => x.trim().toLowerCase()));
  if (c.some((x) => ["Restaurants", "Cafés", "Bars & Pubs"].includes(x)) || t.has("food and drinks") || t.has("food and drink")) return "Food & Drink";
  if (c.includes("Hotels") || t.has("hotel")) return "Hotels";
  if (c.includes("Technology")) return "Electronics";
  if (c.includes("Beauty & Skincare")) return "Beauty & Health";
  if (c.includes("Fashion & Accessories")) {
    if (t.has("jewellery") && !t.has("clothing")) return "Jewellery";
    if ((t.has("footwear") || t.has("accessories") || t.has("bags")) && !t.has("clothing")) return "Shoes & Accessories";
    return "Fashion";
  }
  if (c.includes("Home & Lifestyle")) {
    if (t.has("toys") || t.has("kids")) return "Kids & Toys";
    if (t.has("books") || t.has("statiory") || t.has("gifts")) return "Gifts & Books";
    return "Home";
  }
  if (c.includes("Art & Entertainment")) return "Entertainment";
  if (c.includes("Transport & Services")) return "Services";
  if (t.has("clothing")) return "Fashion";
  if (t.has("beauty") || t.has("fragrance")) return "Beauty & Health";
  return "Services";
};
// Not a place to visit, or drawn as a facility instead.
const SKIP = /^(BEDFORD ST OFFICES|RESIDENTIAL|RETAIL|ENT\.|Taxi Rank|ATM|Information Office|WeWork|Hudson House|Shackleton)$|Underground Station$/;
const brandPages = new Map(J("brand-pages.json").map((u) => [u.split("/").pop(), u]));
const slugOf = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const urlOf = (l) => {
  const p = brandPages.get(slugOf(l.name));
  if (p) return p;
  const w = l.social?.website?.trim();
  if (!w || !/^https?:\/\//.test(w)) return undefined;
  try { const u = new URL(w); for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k); return u.toString(); } catch { return undefined; }
};

const units = [], unplaced = [];
for (const l of locs.filter((l) => l.type === "tenant")) {
  const raw = l.name.replace(/\s+/g, " ").trim();
  if (SKIP.test(raw)) continue;
  const name = RENAME[raw] ?? raw;
  const sp = (l.spaces || []).map((s) => ({ s: spaces[s.id], level: FLOOR[s.floor] })).filter((x) => x.s && x.level);
  if (!sp.length) { unplaced.push({ name, level: "G", reason: "listed in the estate's directory with no position on its map" }); continue; }
  for (const { s, level } of sp) {
    const point = centreOf(s), polygon = polyOf(s);
    if (!inBox(point)) { unplaced.push({ name, level, reason: "estate map puts it outside the mapped area" }); continue; }
    // One unit per outline: a second entry for the same place on the same spot is the same shop.
    if (units.some((u) => u.name === name && u.level === level && M(u.point, point) < 8)) continue;
    units.push({
      name,
      category: category(l, name),
      level,
      ...(polygon && polygon.length >= 4 ? { polygon } : {}),
      point,
      ...(urlOf(l) ? { url: urlOf(l) } : {}),
      ...(NOTES[name] ? { note: NOTES[name] } : {}),
      positionSource: "coventgarden-map",
    });
  }
}

// ---- named places OpenStreetMap has and the estate map does not ----
const OCAT = (t) => {
  const a = t.amenity, s = t.shop, tu = t.tourism;
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "nightclub"].includes(a)) return a === "nightclub" ? "Entertainment" : "Food & Drink";
  if (["theatre", "cinema", "arts_centre"].includes(a)) return "Entertainment";
  if (["museum", "gallery", "attraction"].includes(tu) || a === "place_of_worship") return "Sights";
  if (tu === "hotel") return "Hotels";
  if (t.leisure === "sports_centre" || t.leisure === "swimming_pool" || t.leisure === "fitness_centre") return "Sports";
  if (!s) return null;
  if (["clothes", "fashion", "boutique"].includes(s)) return "Fashion";
  if (["shoes", "bag", "accessories"].includes(s)) return "Shoes & Accessories";
  if (["jewelry", "watches"].includes(s)) return "Jewellery";
  if (["cosmetics", "perfumery", "beauty", "chemist", "optician", "hairdresser"].includes(s)) return "Beauty & Health";
  if (["supermarket", "convenience", "bakery", "deli", "wine", "alcohol", "confectionery", "chocolate", "tea", "coffee", "cheese"].includes(s)) return "Groceries";
  if (["books", "gift", "stationery", "art", "music", "games", "antiques", "second_hand"].includes(s)) return "Gifts & Books";
  if (["toys"].includes(s)) return "Kids & Toys";
  if (["electronics", "mobile_phone", "computer"].includes(s)) return "Electronics";
  if (["interior_decoration", "houseware", "furniture"].includes(s)) return "Home";
  return "Services";
};
const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/&/g, "and").replace(/\bthe\b/g, "").replace(/[^a-z0-9]/g, "");
const same = (a, b) => { const x = norm(a), y = norm(b); return x === y || (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))); };
const fromEstate = units.length;
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const estateSpaces = Object.values(spaces).map(polyOf).filter((r) => r && r.length >= 4);
const sorted = osm.slice().sort((a, b) => (OCAT(T(a)) === "Sights" ? 0 : 1) - (OCAT(T(b)) === "Sights" ? 0 : 1));
for (const e of sorted) {
  const t = T(e);
  if (!t.name || t.disused || t["disused:shop"]) continue;
  const cat = OCAT(t); if (!cat) continue;
  if (["Services"].includes(cat) && !t.shop) continue;
  const p = ptOf(e); if (!p || !inBox(p)) continue;
  const name = t.name.trim();
  if (units.some((u) => same(u.name, name) && M(u.point, p) < 120)) continue;
  // Where the estate maps a shopfront, its map is the current one; OpenStreetMap only fills in the streets it does not cover.
  if (estateSpaces.some((r) => inRing(p, r)) || units.some((u) => u.positionSource !== "osm" && M(u.point, p) < 15)) continue;
  if (/^Covent Garden( Market)?$/.test(name)) continue;
  units.push({ name, category: cat, level: "G", point: p, ...(t.website ? { url: t.website } : {}), positionSource: "osm" });
}
console.log({ fromEstate, fromOsm: units.length - fromEstate });
// Places our guide names that neither the estate map nor OpenStreetMap positions.
for (const name of ["Bloodsports", "Bunga 90"]) if (!units.some((u) => same(u.name, name))) unplaced.push({ name, level: "G", reason: "on neither the estate map nor OpenStreetMap" });

// ---- facilities ----
const facilities = [];
const fac = (type, name, level, point) => { if (!facilities.some((f) => f.type === type && f.level === level && M(f.point, point) < 15)) facilities.push({ type, name, level, point }); };
for (const l of locs.filter((l) => l.name === "Public Toilet" || l.name === "Information Office"))
  for (const s of l.spaces || []) { const sp = spaces[s.id]; if (sp && FLOOR[s.floor]) fac(l.name === "Public Toilet" ? "toilets" : "info", l.name === "Public Toilet" ? "Toilets" : "Information", FLOOR[s.floor], centreOf(sp)); }
for (const e of osm) { const t = T(e), p = ptOf(e); if (p && inBox(p) && t.amenity === "toilets") fac("toilets", t.name || "Toilets", "G", p); }
// Stations: the Tube stations and each of their street entrances.
const stationLabels = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "node" || t.railway !== "station") continue;
  const p = ptOf(e); if (!inBox(p)) continue;
  fac("station", t.name, "G", p);
  stationLabels.push({ text: t.name, kind: "station", point: [p[0], r6(p[1] - 0.00012)] });
}
for (const e of osm) {
  const t = T(e);
  if (e.type !== "node" || t.railway !== "subway_entrance") continue;
  const p = ptOf(e); if (!inBox(p)) continue;
  // Name an entrance after its nearest station.
  const st = facilities.filter((f) => f.type === "station").sort((a, b) => M(a.point, p) - M(b.point, p))[0];
  fac("entrance", `${st ? st.name : "Station"} station entrance${t.name && t.name !== st?.name ? ` (${t.name})` : t.ref ? ` ${t.ref}` : ""}`, "G", p);
}

// ---- levels and outlines ----
const levels = [
  { id: "LG", name: "Lower courtyard", order: -1, elevation: -4, underground: true },
  { id: "G", name: "Street level", order: 0, elevation: 0 },
];
const outlines = [];
const mb = locs.find((l) => l.type === "building" && l.name === "Market Building");
const mbRing = polyOf(spaces[mb.spaces[0].id]);
for (const f of J(MI + "floor.geojson").features) {
  const lv = FLOOR[f.properties.id];
  if (f.properties.name === "Outdoor Map") continue;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) outlines.push({ level: lv, kind: "mall", polygon: p[0].map(([x, y]) => [r6(x), r6(y)]), ...(p.length > 1 ? { holes: p.slice(1).map((h) => h.map(([x, y]) => [r6(x), r6(y)])) } : {}) });
}
for (const lv of ["G", "LG"]) outlines.unshift({ level: lv, kind: "building", polygon: mbRing });
// The Piazza: OpenStreetMap's pedestrian area, a multipolygon whose outer ways are stitched into rings.
const stitch = (lines) => {
  const ch = lines.map((l) => l.slice()), k = (p) => p.join();
  for (let merged = true; merged; ) {
    merged = false;
    outer: for (let i = 0; i < ch.length; i++) for (let j = 0; j < ch.length; j++) {
      if (i === j) continue;
      const a = ch[i], b = ch[j];
      let c = null;
      if (k(a[a.length - 1]) === k(b[0])) c = [...a, ...b.slice(1)];
      else if (k(a[a.length - 1]) === k(b[b.length - 1])) c = [...a, ...b.slice(0, -1).reverse()];
      if (c) { ch[i] = c; ch.splice(j, 1); merged = true; break outer; }
    }
  }
  return ch.filter(closed);
};
const piazzaRel = osm.find((e) => e.type === "relation" && T(e).name === "Covent Garden Piazza");
const piazzaRings = piazzaRel ? stitch(piazzaRel.members.filter((m) => m.role === "outer").map((m) => ring(m))) : [];
for (const r of piazzaRings) outlines.push({ level: "G", kind: "open", polygon: r });

console.log("piazza rings", piazzaRings.length);

// ---- context: streets, buildings, parks, labels ----
const KIND = { trunk: "main", primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", living_street: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  if ((kind === "path" || kind === "lane") && !t.name) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 15 : l * 3.4 + 1; };
const buildings = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.round(Math.max(H(t), base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}
const unitAt = (n) => units.find((u) => u.name === n)?.point;
const osmAt = (n, test = () => true) => { const e = osm.find((e) => T(e).name === n && test(e) && (e.geometry || e.bounds || e.type === "node")); return e ? ptOf(e) : null; };
const labels = [...stationLabels];
const L = (text, kind, p) => { if (p) labels.push({ text, kind, point: p }); else console.log("no label point:", text); };
// On the West Piazza, halfway between St Paul's portico and the Market Building's west front.
const westPiazza = (() => { const a = unitAt("St Paul's Church"), b = cen(mbRing); return a && [r6(a[0] + (b[0] - a[0]) * 0.4), r6(a[1] + (b[1] - a[1]) * 0.4)]; })();
L("Covent Garden Piazza", "area", westPiazza);
L("Market Building", "area", cen(mbRing));
L("Jubilee Market", "area", unitAt("Jubilee Market"));
L("St Paul's Church", "area", unitAt("St Paul's Church"));
L("London Transport Museum", "area", unitAt("London Transport Museum"));
L("Royal Opera House", "area", unitAt("Royal Opera House"));
L("Seven Dials", "area", osmAt("Seven Dials", (e) => e.type === "node") ?? osmAt("Seven Dials"));
L("Seven Dials Market", "area", unitAt("Seven Dials Market"));
L("Neal's Yard", "area", osmAt("Neal's Yard", (e) => T(e).area === "yes"));
L("Leicester Square", "park", osmAt("Leicester Square", (e) => T(e).leisure === "park" || T(e).place));

const home = { centre: [-0.1236, 51.5124], span: 520, azimuth: 0 };
const data = {
  slug: "covent-garden",
  name: "Covent Garden",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "Covent Garden estate map", url: "https://www.coventgarden.london/map-of-covent-garden" },
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  ],
  allName: "3D view",
  streetLevel: "G",
  facades: true,
  home,
  levels,
  outlines,
  units,
  facilities,
  unplaced,
  context: { source: "© OpenStreetMap contributors; shops from the Covent Garden estate map", roads, buildings, parks, labels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, byLevel: units.reduce((a, u) => ((a[u.level] = (a[u.level] || 0) + 1), a), {}), byCat, unplaced: unplaced.length, facilities: facilities.map((f) => f.type + ":" + f.name), roads: roads.length, buildings: buildings.length, parks: parks.length, labels: labels.map((l) => l.text), kb: Math.round(fs.statSync(OUT).size / 1024) });
