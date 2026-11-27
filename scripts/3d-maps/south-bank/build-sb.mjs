// Build data/3d-maps/south-bank.json from the OpenStreetMap extract (osm-sb.json, thames-sb.json):
// Westminster Bridge to Tower Bridge, back to Waterloo and Borough Market. Buildings on both banks
// with their real heights, the river, the bridges, and every named restaurant, bar, shop and venue
// on the south side. Everything sits on one street level. Run from the folder holding the extracts.
import fs from "node:fs";
const OUT = process.argv[2] || "C:/Users/rober/Projects/ltg-review/data/3d-maps/south-bank.json";
const osm = JSON.parse(fs.readFileSync("osm-sb.json", "utf8")).elements;
const T = (e) => e.tags || {};
const r6 = (n) => Math.round(n * 1e6) / 1e6;
const ring = (e) => (e.geometry || []).filter(Boolean).map((g) => [r6(g.lon), r6(g.lat)]);
const closed = (r) => r.length >= 4 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1];
const cen = (r) => { const n = closed(r) ? r.length - 1 : r.length; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i][0]; y += r[i][1]; } return [r6(x / n), r6(y / n)]; };
const inRing = ([x, y], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
const M = (a, b) => Math.hypot((a[0] - b[0]) * 69400, (a[1] - b[1]) * 111300);

const BOX = { w: -0.1235, e: -0.0735, s: 51.4990, n: 51.5118 };
const inBox = ([x, y]) => x >= BOX.w && x <= BOX.e && y >= BOX.s && y <= BOX.n;
const ptOf = (e) => (e.type === "node" ? [r6(e.lon), r6(e.lat)] : e.geometry ? cen(ring(e)) : e.bounds ? [r6((e.bounds.minlon + e.bounds.maxlon) / 2), r6((e.bounds.minlat + e.bounds.maxlat) / 2)] : null);

// ---- the river ----
// The Thames comes as two multipolygons, the river and the Pool of London, each in bank segments.
const riverWays = JSON.parse(fs.readFileSync("thames-sb.json", "utf8")).elements.filter((e) => e.type === "way" && e.geometry);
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
// Each relation stitches into one ring: the Pool of London closes on itself, and the main river
// closes across the water far upstream, outside the map.
const rivers = chains.map((c) => (key(c[0]) === key(c[c.length - 1]) ? c : [...c, c[0]]));
const inWater = (p) => rivers.some((r) => inRing(p, r));
// South of the river means the river lies due north. A point on the water (a moored ship, a pier)
// belongs to whichever bank is nearer.
const STEP = 0.00004;
const toLand = (p, dir) => { for (let y = p[1], n = 0; n < 400; n++, y += dir * STEP) if (!inWater([p[0], y])) return n; return 999; };
const onSouthSide = (p) => {
  if (inWater(p)) return toLand(p, -1) < toLand(p, 1);
  for (let y = p[1]; y < BOX.n + 0.004; y += STEP) if (inWater([p[0], y])) return true;
  return false;
};
console.log({ riverWays: riverWays.length, rivers: rivers.map((r) => r.length) });

const CAT = (t) => {
  const a = t.amenity, s = t.shop, l = t.leisure, tu = t.tourism;
  if (["restaurant", "cafe", "fast_food", "bar", "pub", "food_court", "ice_cream", "biergarten"].includes(a)) return "Food & Drink";
  if (["cinema", "theatre", "arts_centre", "nightclub", "concert_hall"].includes(a) || ["bowling_alley", "amusement_arcade", "escape_game"].includes(l)) return "Entertainment";
  if (["museum", "gallery", "attraction", "aquarium"].includes(tu)) return "Sights";
  if (tu === "hotel") return "Hotels";
  if (["fitness_centre", "sports_centre"].includes(l)) return "Beauty & Health";
  if (["marketplace"].includes(a)) return "Groceries";
  if (["bank", "post_office", "bureau_de_change", "pharmacy"].includes(a)) return a === "pharmacy" ? "Beauty & Health" : "Services";
  if (!s) return null;
  if (["clothes", "fashion", "boutique", "tailor", "shoes", "bag", "jewelry", "watches", "accessories"].includes(s)) return "Fashion";
  if (["cosmetics", "perfumery", "beauty", "hairdresser", "chemist", "optician"].includes(s)) return "Beauty & Health";
  if (["supermarket", "convenience", "greengrocer", "bakery", "butcher", "deli", "wine", "alcohol", "confectionery", "chocolate", "tea", "coffee", "beverages", "pastry", "health_food", "food", "seafood", "cheese"].includes(s)) return "Groceries";
  if (["books", "gift", "stationery", "newsagent", "florist", "art", "music", "games", "toys", "antiques", "second_hand"].includes(s)) return "Gifts & Books";
  return "Services";
};

// Names as readers search for them.
const RENAME = { "The Anchor": "The Anchor Bankside" };
// ---- units: south of the river, one per name within 60 m ----
// Sights, venues and hotels first, so the Tate Modern is the gallery and not its gift shop.
const PRI = (e) => (["Sights", "Entertainment", "Hotels"].includes(CAT(T(e))) ? 0 : 1);
const units = [];
for (const e of osm.slice().sort((a, b) => PRI(a) - PRI(b))) {
  const t = T(e);
  if (!t.name) continue;
  const cat = CAT(t);
  if (!cat) continue;
  const p = ptOf(e);
  if (!p || !inBox(p) || !onSouthSide(p)) continue;
  const name = RENAME[t.name.trim()] ?? t.name.trim();
  if (units.some((u) => u.name === name && M(u.point, p) < 60)) continue;
  units.push({
    name,
    category: cat,
    level: "L0",
    point: p,
    ...(t.website ? { url: t.website } : {}),
    ...(t.opening_hours ? { hours: t.opening_hours } : {}),
    positionSource: "osm",
  });
}

const levels = [{ id: "L0", name: "Street level", order: 0, elevation: 0 }];
// Draw the water only inside a margin round the box, so the river stops where the map does.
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
const outlines = rivers.map(clip).filter(Boolean).map((p) => ({ level: "L0", kind: "water", polygon: p }));

// ---- facilities ----
const facilities = [];
for (const e of osm) {
  const t = T(e), p = ptOf(e);
  if (!p || !inBox(p) || !onSouthSide(p)) continue;
  if (t.amenity === "toilets") facilities.push({ type: "toilets", name: t.name || "Toilets", level: "L0", point: p });
}
const stations = new Map();
for (const e of osm) {
  const t = T(e);
  if (e.type !== "node" || !(t.railway === "station" || (t.public_transport === "station" && t.railway))) continue;
  const p = ptOf(e); if (!inBox(p)) continue;
  const line = t.network === "London Underground" ? "Underground" : /Docklands/.test(t.network || "") ? "DLR" : t.station === "subway" ? "Underground" : "rail";
  const name = `${t.name} (${line})`;
  if (![...stations.keys()].some((k) => k.startsWith(t.name + " ("))) stations.set(name, p);
}
const stationLabels = [];
for (const [name, p] of stations) {
  const short = name.replace(/ \((rail|Underground)\)$/, "");
  facilities.push({ type: "station", name: short, level: "L0", point: p });
  stationLabels.push({ text: short, kind: "station", point: [p[0], r6(p[1] - 0.00012)] });
}

// ---- context: streets, buildings, parks, labels ----
const KIND = { trunk: "main", primary: "main", secondary: "main", tertiary: "main", unclassified: "street", residential: "street", service: "lane", pedestrian: "pedestrian", footway: "path", path: "path", steps: "path", cycleway: "path" };
const roads = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || t.tunnel === "yes" || t.indoor || t.layer && parseInt(t.layer, 10) < 0) continue;
  const kind = KIND[t.highway]; if (!kind) continue;
  const line = ring(e); if (!line.some(inBox)) continue;
  const bridge = !!t.bridge && t.bridge !== "no";
  if ((kind === "path" || kind === "lane") && !t.name && !bridge) continue;
  roads.push({ ...(t.name ? { name: t.name } : {}), kind, line, ...(bridge ? { bridge: true } : {}) });
}
const H = (t) => { const h = parseFloat(t.height); if (!Number.isNaN(h)) return h; const l = parseFloat(t["building:levels"]); return Number.isNaN(l) ? 12 : l * 3.4; };
// The London Eye is drawn as a real wheel (context.wheels), so its OSM block and the stack of
// slices modelling the rim are left out.
const eye = osm.find((e) => e.id === 204068874);
const eyeRing = eye ? ring(eye) : null, eyeC = eyeRing ? cen(eyeRing) : null;
const isEye = (e, r) => eye && (e.id === eye.id || (M(cen(r), eyeC) < 75 && (T(e)["building:part"] || T(e)["building:part"] === "no" || !T(e).name) && !T(e).amenity));
const buildings = [];
for (const e of osm) {
  const t = T(e);
  if (e.type !== "way" || !e.geometry || !(t.building || t["building:part"])) continue;
  if (t.building === "roof" || t.location === "underground" || (t.layer && parseInt(t.layer, 10) < 0 && t.location !== "surface")) continue;
  const r = ring(e); if (!closed(r) || !inBox(cen(r)) || isEye(e, r)) continue;
  const base = parseFloat(t.min_height) || (parseFloat(t["building:min_level"]) || 0) * 3.4;
  buildings.push({ ...(t.name ? { name: t.name } : {}), height: Math.round(Math.max(H(t), base + 3) * 10) / 10, base: Math.round(base * 10) / 10, polygon: r, ...(t["building:colour"] ? { colour: t["building:colour"] } : {}), ...(t["building:material"] ? { material: t["building:material"] } : {}), ...(t["roof:colour"] ? { roof: t["roof:colour"] } : {}) });
}
// Tower Bridge is granite and Portland stone over a steel frame; without a material its towers would
// draw as glass offices.
const TB = [-0.07545, 51.50555];
for (const b of buildings) if (!b.material && M(cen(b.polygon), TB) < 140) { b.material = "stone"; b.colour ??= "#d8cdb4"; }
const parks = [];
for (const e of osm) {
  const t = T(e); if (e.type !== "way" || !e.geometry) continue;
  const kind = ["park", "garden"].includes(t.leisure) ? "park" : t.landuse === "grass" ? "grass" : null;
  const r = ring(e); if (!kind || !closed(r) || !inBox(cen(r))) continue;
  parks.push({ kind, polygon: r });
}
const named = (n) => osm.find((e) => T(e).name === n && (e.geometry || e.bounds || e.type === "node"));
const at = (n) => { const e = named(n); return e ? ptOf(e) : null; };
const labels = [...stationLabels];
const L = (text, kind, name) => { const p = Array.isArray(name) ? name : at(name); if (p) labels.push({ text, kind, point: p }); else console.log("no label point:", name); };
for (const [text, name] of [
  ["London Eye", "London Eye"], ["Southbank Centre", "Royal Festival Hall"], ["National Theatre", "National Theatre"],
  ["BFI Southbank", "BFI Southbank"], ["OXO Tower", "OXO Tower Wharf"], ["Tate Modern", "Tate Modern"], ["Shakespeare's Globe", "Shakespeare's Globe"],
  ["Borough Market", "Borough Market"], ["Southwark Cathedral", "Southwark Cathedral"], ["The Shard", "The Shard"], ["Hay's Galleria", "Hay's Galleria"],
  ["HMS Belfast", "HMS Belfast"], ["Tower Bridge", "Tower Bridge"], ["Tower of London", "Tower of London"],
  ["The Old Vic", "The Old Vic"], ["Young Vic", "The Young Vic"],
]) L(text, "area", name);
for (const [text, name] of [["Jubilee Gardens", "Jubilee Gardens"], ["Potters Fields Park", "Potters Fields Park"]]) L(text, "park", name);
for (const n of ["Westminster Bridge", "Waterloo Bridge", "Blackfriars Bridge", "Millennium Bridge", "London Bridge"]) L(n, "area", n);
labels.push({ text: "River Thames", kind: "water", point: [-0.1005, 51.5086] });

// The Eye: 120 m across, 32 capsules, 135 m to the top. It really turns once in 30 minutes; the map
// runs it once every two minutes so the movement shows.
const wheels = eyeRing ? [{ a: eyeRing[0].map((v, i) => r6((v + eyeRing[1][i]) / 2)), b: eyeRing[2].map((v, i) => r6((v + eyeRing[3][i]) / 2)), land: [r6(eyeC[0] + 0.001), eyeC[1]], radius: 60, hub: 72, capsules: 32, period: 120 }] : [];
const data = {
  slug: "south-bank",
  name: "South Bank",
  checkedAt: new Date().toISOString().slice(0, 10),
  sources: [{ label: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" }],
  allName: "3D view",
  streetLevel: "L0",
  facades: true,
  levels,
  outlines,
  units,
  facilities,
  unplaced: [],
  context: { source: "© OpenStreetMap contributors", roads, buildings, parks, labels, wheels },
};
fs.writeFileSync(OUT, JSON.stringify(data));
const byCat = units.reduce((a, u) => ((a[u.category] = (a[u.category] || 0) + 1), a), {});
console.log({ units: units.length, byCat, facilities: facilities.length, stations: [...stations.keys()], roads: roads.length, buildings: buildings.length, tallest: buildings.sort((a, b) => b.height - a.height).slice(0, 4).map((b) => `${b.name || "?"} ${b.height}`), parks: parks.length, labels: labels.length, kb: Math.round(fs.statSync(OUT).size / 1024) });
