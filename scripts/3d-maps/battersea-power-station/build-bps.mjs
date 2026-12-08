// Build data/3d-maps/battersea-power-station.json.
// Inside: the estate's own map (mappedin/, from mappedin-bps.mjs) gives every shop, restaurant, toilet
// and lift with its real outline and floor. Outside: OpenStreetMap (osm-bps.json, thames-bps.json, from
// osm-bps.mjs) gives the Power Station's walls and chimneys with their heights, the streets, the
// railway, the river and the buildings round it. Run from this folder.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/battersea-power-station.json";
const J = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const osm = J("osm-bps.json").elements;
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);

const BOX = { w: -0.1520, e: -0.1365, s: 51.4776, n: 51.4860 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;

// ---- the Power Station from OpenStreetMap ----
const shell = osm.find((e) => e.id === 4965216); // the listed building's outline
const shellRing = ring(shell);
const PS = cen(shellRing);
const partWays = osm.filter((e) => e.type === "way" && T(e)["building:part"] && e.geometry && inRing(cen(ring(e)), shellRing));
const chimneyWays = partWays.filter((e) => T(e).man_made === "chimney");
const brickParts = partWays.filter((e) => T(e).man_made !== "chimney");
// Heights are OpenStreetMap's: the boiler house 50 m, its corner towers 55 m, the turbine halls 30 m and
// 35 m, the chimneys from 50 m to 103 m. OSM leaves the space between the parts unmapped, so the
// building's own outline is drawn too, at the turbine halls' 30 m, under the parts.
const H = (t, fallback) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? fallback : l * 3.4; };
const psBuildings = [
  { name: "Battersea Power Station", polygon: shellRing, height: H(T(shell), 30), base: 0, material: "brick", seeThrough: true },
  ...brickParts.map((e) => ({ polygon: ring(e), height: H(T(e), 30), base: parseFloat(T(e).min_height) || 0, material: "brick", seeThrough: true })),
];
const chimneys = chimneyWays.map((e) => {
  const r = ring(e), c = cen(r);
  const radius = r.slice(0, -1).reduce((s, p) => s + M(p, c), 0) / (r.length - 1);
  return { centre: c, radius: Math.round(radius * 10) / 10, height: H(T(e), 103), base: parseFloat(T(e).min_height) || 50, colour: "#fbf8ef" };
});
// The Chimney Lift runs up the north-west chimney (the operator: "109 metres to the top of the north-west
// chimney"). North-west on the ground: the chimney furthest along north-minus-east.
const nw = chimneys.slice().sort((a, b) => (b.centre[1] * 111300 - b.centre[0] * 69400) - (a.centre[1] * 111300 - a.centre[0] * 69400))[0];
// Floor heights inside: estimates. The estate map numbers the floors but gives no heights; 4.5 m a storey.
const ELEV = { GF: 0, UGF: 4.5, L1: 9 };
nw.lift = { from: ELEV.L1, top: 109 };
console.log({ parts: brickParts.map((e) => T(e).height), chimneys: chimneys.map((c) => [c.radius, c.base, c.height]), nw: nw.centre });

// ---- the river ----
const riverWays = J("thames-bps.json").elements.filter((e) => e.type === "way" && e.geometry);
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
const clip = (poly, m = 0.0015) => {
  const E = [[0, BOX.w - m, 1], [0, BOX.e + m, -1], [1, BOX.s - m, 1], [1, BOX.n + m, -1]];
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

// ---- the estate's own map ----
const MI = "mappedin/";
const floors = J(MI + "floor.geojson").features;
const LEVEL_OF = { "Ground Floor": "GF", "Upper Ground Floor": "UGF", "First Floor": "L1" };
const floorLevel = Object.fromEntries(floors.map((f) => [f.properties.id, LEVEL_OF[f.properties.name] ?? null]));
const spaces = {};
for (const f of fs.readdirSync(MI + "space")) for (const s of J(MI + "space/" + f).features) spaces[s.properties.id] = s;
const locs = J(MI + "enterprise/locations.json");
const cats = J(MI + "enterprise/categories.json");
const catsOf = (id) => cats.filter((c) => c.locations.includes(id)).map((c) => c.name);
const nodes = Object.fromEntries(J(MI + "node.geojson").features.map((n) => [n.properties.id, n.geometry.coordinates]));
const polyOf = (s) => (s.geometry.type === "Polygon" ? s.geometry.coordinates[0].map(([x, y]) => [r6(x), r6(y)]) : null);
const centreOf = (s) => (s.properties.center ? s.properties.center.map(r6) : s.geometry.type === "Point" ? s.geometry.coordinates.map(r6) : cen(polyOf(s)));

const levels = [
  { id: "GF", name: "Ground Floor", order: 0, elevation: ELEV.GF },
  { id: "UGF", name: "Upper Ground Floor", order: 1, elevation: ELEV.UGF },
  { id: "L1", name: "First Floor", order: 2, elevation: ELEV.L1 },
];
// Floors: the estate map's floor areas inside the Power Station. Its Upper Ground Floor runs out to Circus
// West Village too; those parts stay off so they do not float above the street in the 3D view.
const outlines = [];
for (const f of floors) {
  const lv = floorLevel[f.properties.id]; if (!lv) continue;
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const p of polys) {
    const outer = p[0].map(([x, y]) => [r6(x), r6(y)]);
    if (!inRing(cen(outer), shellRing)) continue;
    outlines.push({ level: lv, kind: "mall", polygon: outer, ...(p.length > 1 ? { holes: p.slice(1).map((h) => h.map(([x, y]) => [r6(x), r6(y)])) } : {}) });
  }
  outlines.push({ level: lv, kind: "building", polygon: shellRing });
}
for (const r of rivers.map((p) => clip(p)).filter(Boolean)) outlines.push({ level: "GF", kind: "water", polygon: r });

// Categories from the estate map's own (Eat & Drink, Shop, See & Do) and its tags.
const NAME_CAT = {
  "Marks & Spencer Foodhall": "Groceries", "Oseyo": "Groceries", "The Battersea General Store": "Groceries", "Holland & Barrett": "Beauty & Health",
  "LEGO": "Kids & Toys", "Waterstones": "Gifts & Books", "Moleskine": "Gifts & Books", "Postmark": "Gifts & Books", "Clarendon Fine Art": "Gifts & Books",
  "The Chimney Lift Shop": "Gifts & Books", "Battersea Power Supplies Museum + Gift Shop": "Sights", "The Chimney Lift": "Sights",
  "art’otel London Battersea Power Station": "Hotels", "Moyses Stevens": "Gifts & Books", "Royal Selangor": "Home", "Nespresso": "Groceries",
  "POP MART ROBOSHOP": "Kids & Toys", "Venchi": "Food & Drink", "Läderach": "Food & Drink",
};
const category = (l, name) => {
  if (NAME_CAT[name]) return NAME_CAT[name];
  const c = catsOf(l.id), t = new Set(l.tags || []);
  if (c.includes("Eat & Drink")) return "Food & Drink";
  if (t.has("Transport")) return "Services";
  if (c.includes("See & Do") && !c.includes("Shop")) {
    if (t.has("Fitness")) return "Sports";
    if (t.has("Health and Wellness") || t.has("Hair and Beauty")) return "Beauty & Health";
    return "Entertainment";
  }
  if (t.has("Watches")) return "Jewellery";
  if (t.has("Technology")) return "Electronics";
  if (t.has("Hair and Beauty") || t.has("Health and Wellness") && !t.has("Menswear") && !t.has("Womenswear")) return "Beauty & Health";
  if (t.has("Fitness") && !t.has("Menswear") && !t.has("Womenswear")) return "Sports";
  if (t.has("Menswear") || t.has("Womenswear")) return "Fashion";
  if (t.has("Childrenswear")) return "Fashion";
  if (t.has("Footwear") || t.has("Accessories")) return "Shoes & Accessories";
  if (t.has("Homeware")) return "Home";
  if (c.includes("See & Do")) return "Entertainment";
  return "Fashion";
};
const clean = (s) => s.replace(/[®©™]/g, "").replace(/\s+/g, " ").trim();
const norm = (s) => clean(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
const pages = Object.fromEntries(Object.entries(J("retailer-pages.json")).map(([n, u]) => [norm(n), u]));
// The operator's page where it has one; otherwise the place's own site, without tracking parameters.
const urlOf = (l) => {
  const p = pages[norm(l.name)];
  if (p) return p;
  const w = l.social?.website;
  if (!w) return undefined;
  try { const u = new URL(w); for (const k of [...u.searchParams.keys()]) if (/^utm_|^booking$/.test(k)) u.searchParams.delete(k); return u.toString(); } catch { return undefined; }
};
const NOTES = {
  "The Chimney Lift": "The glass lift inside the north-west chimney, rising to a 360-degree viewing platform 109 metres up.",
};
// Shown elsewhere or not a place to visit.
const SKIP = { "Sales & Lettings Suite": "flat sales office", "Santa’s Workshop": "seasonal, Christmas only" };

const units = [], unplaced = [];
const spaceTaken = new Set();
const tenants = locs.filter((l) => l.type === "tenant");
// Where several tenants share one outline (a food hall and its counters), the first in this order keeps the
// outline and the rest sit at its centre.
const PRIMARY = new Set(["Arcade", "art’otel London Battersea Power Station", "The Cinema In The Power Station", "Watches of Switzerland", "The Chimney Lift", "Under Armour", "Macaroni Penguin", "WatchHouse", "Battersea Power Wash"]);
tenants.sort((a, b) => Number(PRIMARY.has(b.name)) - Number(PRIMARY.has(a.name)));
for (const l of tenants) {
  const name = clean(l.name);
  if (SKIP[l.name]) { unplaced.push({ name, reason: SKIP[l.name] }); continue; }
  if ((l.tags || []).includes("Coming Soon")) { unplaced.push({ name, reason: "coming soon on the estate map" }); continue; }
  const sps = l.spaces.map((s) => ({ s: spaces[s.id], lv: floorLevel[s.floor] })).filter((x) => x.s && x.lv);
  if (!sps.length) { unplaced.push({ name, reason: "no position on the estate map" }); continue; }
  const cat = category(l, name), url = urlOf(l);
  const seen = new Set();
  for (const { s, lv } of sps) {
    if (seen.has(lv + s.properties.id)) continue;
    seen.add(lv + s.properties.id);
    const poly = polyOf(s);
    const shared = spaceTaken.has(lv + s.properties.id);
    spaceTaken.add(lv + s.properties.id);
    units.push({
      name, category: cat, level: lv,
      ...(s.properties.externalId && !/^POLY-/.test(s.properties.externalId) ? { unit: s.properties.externalId } : {}),
      ...(poly && !shared ? { polygon: poly } : {}),
      point: centreOf(s),
      ...(url ? { url } : {}),
      ...(NOTES[l.name] ? { note: NOTES[l.name] } : {}),
      positionSource: "estate-map",
    });
  }
}

// ---- facilities ----
const FAC = { "Toilets": "toilets", "Men's Toilets": "toilets", "Women's Toilets": "toilets", "Accessible Toilets": "toilets", "Lift": "lift", "Escalator": "escalator", "Baby Changing Room": "baby-change", "Battersea Power Station Underground": "station" };
const facilities = [];
for (const l of locs.filter((x) => FAC[x.name])) {
  for (const sp of l.spaces) {
    const s = spaces[sp.id], lv = floorLevel[sp.floor];
    if (!s || !lv) continue;
    // Men's, women's and accessible toilets round one lobby are one set: one badge within 25 m.
    if (FAC[l.name] === "toilets" && facilities.some((f) => f.type === "toilets" && f.level === lv && M(f.point, centreOf(s)) < 25)) continue;
    facilities.push({ type: FAC[l.name], name: FAC[l.name] === "station" ? "Battersea Power Station station (Northern line)" : l.name, level: lv, point: centreOf(s) });
  }
}

// ---- context: streets, rail, buildings, parks ----
const KIND = { trunk: "main", primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", living_street: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || (t.layer && parseInt(t.layer, 10) < 0) || t.level) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  const bridge = !!t.bridge && t.bridge !== "no";
  if ((kind === "path" || kind === "lane") && !t.name && !bridge) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line: line.map(([x, y]) => [r5(x), r5(y)]), ...(bridge ? { bridge: true } : {}) });
}
const rail = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.railway !== "rail" || t.tunnel === "yes" || t.service === "yard" || t.service === "siding") continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  rail.push({ line: line.map(([x, y]) => [r5(x), r5(y)]), ...(t.bridge && t.bridge !== "no" ? { bridge: true } : {}) });
}
const unitPts = units.map((u) => u.point ?? cen(u.polygon));
const psIds = new Set([shell.id, ...partWays.map((e) => e.id)]);
const buildings = [...psBuildings];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || psIds.has(e.id) || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0)) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r))) continue;
  // Only the buildings the estate's shops, restaurants and hotel are in: the rest of Nine Elms
  // hid the estate behind it (Rob, 8 Dec 2026). They draw see-through so the units inside show.
  if (!unitPts.some((p) => inRing(p, r))) continue;
  // A building with parts is drawn as its parts.
  if (t.building && osm.some((p) => p !== e && p.type === "way" && T(p)["building:part"] && p.geometry && inRing(cen(ring(p)), r))) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  // Far from the Power Station, fewer decimals keep the file small; 5 decimals is still about a metre.
  const far = M(cen(r), PS) > 220;
  // OSM gives storeys; 3.1 m a storey for these flats and offices (3.4 m read Pearce House's 18 storeys as 61 m);
  // four storeys where OSM gives neither.
  const h = parseFloat(t.height) || (parseFloat(t["building:levels"]) || 4) * 3.1;
  buildings.push({ seeThrough: true, height: Math.round(Math.max(h, base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: far ? r.map(([x, y]) => [r5(x), r5(y)]) : r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r.map(([x, y]) => [r5(x), r5(y)]) });
}

// ---- walking times: shortest path over OpenStreetMap's footways and streets ----
const graph = new Map();
const nkey = (p) => p.join();
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !t.highway || ["motorway", "construction", "proposed", "bus_guideway"].includes(t.highway) || t.access === "private" || t.foot === "no") continue;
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
const locCentre = (n) => { const l = locs.find((x) => x.name === n); const s = l.spaces.map((x) => spaces[x.id]).find(Boolean); return centreOf(s); };
const queensCircus = cen(ring(osm.find((e) => e.id === 4003087)));
const stationNode = osm.find((e) => e.id === 9097860108);
const station = [r6(stationNode.lon), r6(stationNode.lat)];
const toPark = walk(locCentre("West Entrances"), queensCircus);
const toStation = walk(locCentre("Boulevard Entrance"), station);
const mins = (m) => Math.max(1, Math.round(m / 80)); // 80 m a minute, an easy walking pace
console.log({ toPark, toStation, parkMin: mins(toPark), stationMin: mins(toStation) });

// ---- labels ----
const labels = [];
const nodeOf = (n, floor) => { const l = locs.find((x) => x.name === n); const nd = l?.nodes.find((x) => !floor || floorLevel[x.map] === floor) ?? l?.nodes[0]; return nd ? nodes[nd.id].map(r6) : null; };
for (const n of ["Turbine Hall A", "Turbine Hall B"]) { const p = nodeOf(n, "GF"); if (p) labels.push({ text: n, kind: "area", point: p, height: 10 }); }
const crb = units.find((u) => u.name === "Control Room B");
if (crb) labels.push({ text: "Control Room B", kind: "area", point: crb.point, height: 4, view: "levels" });
labels.push({ text: "Chimney Lift", kind: "area", point: nw.centre, height: 140 });
labels.push({ text: "River Thames", kind: "water", point: [-0.1440, 51.4840] });
// The river-bus pier, at TfL's position for stop 930GBSP (Uber Boat by Thames Clippers).
labels.push({ text: "Uber Boat pier", kind: "area", point: [-0.144158, 51.483498], height: 3, href: "/articles/how-to-use-london-river-boats/" });
const chelsea = osm.find((e) => e.id === 5079987);
if (chelsea) labels.push({ text: "Chelsea Bridge", kind: "bridge", point: cen(ring(chelsea)) });
const gros = osm.find((e) => e.id === 125623853);
if (gros) { const r = ring(gros); labels.push({ text: "Grosvenor Railway Bridge", kind: "bridge", point: r[Math.floor(r.length / 2)] }); }
// The station pointer also sits partway along the way there; the station itself carries its own marker.
const blvd = locCentre("Boulevard Entrance");
const stationPtr = [r6(blvd[0] + (station[0] - blvd[0]) * 0.6), r6(blvd[1] + (station[1] - blvd[1]) * 0.6)];
labels.push({ text: `Tube (Northern line), about ${mins(toStation)} min walk`, kind: "pointer", dir: "down", point: stationPtr });
// The park pointer sits partway along the way there, so it stays inside the opening view; its arrow is a
// compass direction and turns with the map.
const westEnt = locCentre("West Entrances");
const parkPtr = [r6(westEnt[0] + (queensCircus[0] - westEnt[0]) * 0.35), r6(westEnt[1] + (queensCircus[1] - westEnt[1]) * 0.35)];
labels.push({ text: `Battersea Park, about ${mins(toPark)} min walk`, kind: "pointer", dir: "down-left", point: parkPtr, href: "/articles/battersea-area-guide/" });

const data = {
  slug: "battersea-power-station",
  name: "Battersea Power Station",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [
    { label: "Battersea Power Station map", url: "https://batterseapowerstation.co.uk/map/" },
    { label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  ],
  allName: "3D view",
  defaultView: "all",
  streetLevel: "GF",
  facades: true,
  interior3d: shellRing,
  // Open looking at the Power Station from the river, as most photographs of it are taken.
  // Centred west of the Power Station so Arches Lane, under the railway, and the pier are in the first view.
  home: { centre: [r6(PS[0] - 0.0006), r6(PS[1] - 0.0001)], span: 500, azimuth: 195 },
  levels,
  outlines,
  units,
  facilities,
  unplaced,
  context: { source: "© OpenStreetMap contributors", roads, rail, buildings, parks, labels, chimneys },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, byLevel: units.reduce((a, u) => ((a[u.level] = (a[u.level] || 0) + 1), a), {}), byCat, noUrl: units.filter((u) => !u.url).map((u) => u.name), unplaced: unplaced.map((u) => u.name), facilities: facilities.length, roads: roads.length, rail: rail.length, buildings: buildings.length, parks: parks.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
