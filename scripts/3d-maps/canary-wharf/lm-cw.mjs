// Canary Wharf's own estate map (Living Map tiles, fetched by grab-cw.mjs into lm-cw.json):
// every shop and restaurant as its real outline on its real level, the mall concourses, toilets and lifts.
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire("C:/Users/rober/AppData/Local/Temp/claude/feed53a67f6bbf79/d3d4521d-89c3-456e-99bc-59f995df54a1/scratchpad/vt/");
const pc = require("polygon-clipping");

const r7 = (n) => Math.round(n * 1e7) / 1e7;
export const LM_LEVEL = {
  "-4.0": { id: "B4", n: -4 }, "-3.0": { id: "B3", n: -3 }, "-2.0": { id: "B2", n: -2 }, "-1.0": { id: "B1", n: -1 },
  "-0.5": { id: "B1M", n: -0.5 }, "0.0": { id: "L0", n: 0 }, "1.0": { id: "L1", n: 1 }, "2.0": { id: "L2", n: 2 },
};
// Drop points that sit within 25 cm of a straight edge (Douglas-Peucker), to keep the file small.
const K = Math.cos((51.505 * Math.PI) / 180), TOL = 0.25 / 111320;
function simplify(ring) {
  if (ring.length < 6) return ring;
  const keep = new Array(ring.length).fill(false);
  keep[0] = keep[ring.length - 1] = true;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = [ring[a][0] * K, ring[a][1]], [bx, by] = [ring[b][0] * K, ring[b][1]];
    const L = Math.hypot(bx - ax, by - ay) || 1e-12;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - ring[i][1]) - (ax - ring[i][0] * K) * (by - ay)) / L;
      if (d > best) { best = d; bi = i; }
    }
    if (best > TOL) { keep[bi] = true; stack.push([a, bi], [bi, b]); }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}
const area = (ring) => Math.abs(ring.reduce((a, [x1, y1], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; return a + x1 * y2 - x2 * y1; }, 0) / 2);
const centroid = (ring) => { let x = 0, y = 0; for (const [a, b] of ring) { x += a; y += b; } return [r7(x / ring.length), r7(y / ring.length)]; };
export const inRing = ([x, y], ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

// Living Map's type and its popup subheading to our categories.
function category(p) {
  const t = p.type, c = p.class, sub = p.popup_subheader || "";
  if (c === "food_and_drink") return "Food & Drink";
  if (t === "food_and_drink") return /cafe|food to go/i.test(sub) ? "Food & Drink" : "Groceries";
  if (t === "clothing") return "Fashion";
  if (["beauty", "health", "optician"].includes(t) || (c === "healthcare" && /face|beauty/i.test(p.name))) return "Beauty & Health";
  if (["gym", "sports_centre", "sport"].includes(t)) return "Sports";
  if (["supermarket", "convenience"].includes(t)) return "Groceries";
  if (t === "department_store") return "Department Store";
  if (t === "electronics") return "Electronics";
  if (t === "homeware") return "Home";
  if (t === "accessories") return "Shoes & Accessories";
  if (["stationery", "book", "books", "gifts", "florist"].includes(t)) return "Gifts & Books";
  if (c === "entertainment" || c === "leisure" || t === "attraction" || t === "venue") return "Entertainment";
  if (c === "facility" || c === "education" || c === "tourism" || c === "event_space" || c === "healthcare" || c === "other") return "Services";
  if (["bank", "post_office", "estate_agent", "travel_agent", "automotive"].includes(t)) return "Services";
  if (/swarovski|watch|chisholm|pandora|goldsmith/i.test(p.name)) return "Jewellery";
  if (/jewel|watch/i.test(sub)) return "Jewellery";
  if (/shoe|accessor|bag/i.test(sub) && !/dry ?clean|shoe care/i.test(sub)) return "Shoes & Accessories";
  if (/technolog|electronic|phone/i.test(sub)) return "Electronics";
  if (/beauty|health|pharm/i.test(sub)) return "Beauty & Health";
  if (/fashion|cloth/i.test(sub)) return "Fashion";
  if (/home|interior/i.test(sub)) return "Home";
  if (/gift|book|card|art|flor/i.test(sub)) return "Gifts & Books";
  if (/sport|fitness|gym/i.test(sub)) return "Beauty & Health";
  return "Services";
}

export function loadLivingMap(file, inBox) {
  const feats = JSON.parse(fs.readFileSync(file, "utf8")).features.filter((f) => f.properties._layer === "indoor" && f.properties.closed !== true);
  // Pieces of one feature are clipped at tile edges: union them back together.
  const groups = new Map();
  for (const f of feats) {
    if (!f.geometry.type.includes("Polygon")) continue;
    const p = f.properties;
    const key = `${p.lm_id ?? p.uid ?? p.geom_id}|${p.floor_level}|${p.name ?? ""}|${p.type}`;
    const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    if (!groups.has(key)) groups.set(key, { p, polys: [] });
    groups.get(key).polys.push(...polys);
  }
  const merged = [];
  for (const { p, polys } of groups.values()) {
    let u;
    try { u = pc.union(...polys.map((x) => [x])); } catch { u = polys; }
    for (const poly of u) merged.push({ p, ring: simplify(poly[0].map(([x, y]) => [r7(x), r7(y)])), holes: poly.slice(1).map((h) => simplify(h.map(([x, y]) => [r7(x), r7(y)]))), area: area(poly[0]) });
  }

  const regions = merged.filter((m) => m.p.category === "living_map" && m.p.class === "region").map((m) => m.ring);
  const units = [], outlines = [], facilities = [], used = new Set();
  const seen = new Set(), polyIds = new Set();
  const isShop = (p) => p.category === "unit" && p.name && !["circulation", "restroom"].includes(p.class) && !["vacant", "parking", "lift"].includes(p.type);
  // Largest piece first, so a unit split into two keeps its main room.
  for (const m of [...merged].sort((a, b) => b.area - a.area)) {
    const p = m.p, L = LM_LEVEL[p.floor_level];
    if (!L || !inBox(centroid(m.ring))) continue;
    if (isShop(p)) {
      polyIds.add(p.lm_id);
      const key = `${p.name.trim()}|${L.id}`;
      if (seen.has(key)) continue;
      seen.add(key); used.add(L.n);
      units.push({
        name: p.name.trim(), category: category(p), level: L.id, polygon: m.ring, point: centroid(m.ring),
        ...(p.url ? { url: p.url } : {}), ...(p.opening_times ? { hours: p.opening_times } : {}), positionSource: "estate-map",
      });
    } else if (p.category === "unit" && p.class === "restroom") {
      facilities.push({ type: "toilets", name: p.name || "Toilets", level: L.id, point: centroid(m.ring) });
    } else if (p.category === "room" && ["floor", "corridor", "vista", "section"].includes(p.type) || (p.category === "area" && p.type === "section")) {
      used.add(L.n);
      outlines.push({ level: L.id, kind: "mall", polygon: m.ring, ...(m.holes.length ? { holes: m.holes } : {}) });
    } else if ((p.category === "room" && p.type === "back_of_house") || (p.category === "unit" && p.type === "vacant")) {
      outlines.push({ level: L.id, kind: "building", polygon: m.ring, ...(m.holes.length ? { holes: m.holes } : {}) });
    }
  }
  // Units the estate map shows as a pin only.
  for (const f of feats) {
    const p = f.properties, L = LM_LEVEL[p.floor_level];
    if (f.geometry.type !== "Point" || !L) continue;
    const pt = [r7(f.geometry.coordinates[0]), r7(f.geometry.coordinates[1])];
    if (!inBox(pt)) continue;
    if (isShop(p) && !polyIds.has(p.lm_id)) {
      const key = `${p.name.trim()}|${L.id}`;
      if (seen.has(key)) continue;
      seen.add(key); used.add(L.n);
      units.push({ name: p.name.trim(), category: category(p), level: L.id, point: pt, ...(p.url ? { url: p.url } : {}), ...(p.opening_times ? { hours: p.opening_times } : {}), positionSource: "estate-map" });
    } else if (p.category === "unit" && p.class === "restroom") facilities.push({ type: "toilets", name: p.name || "Toilets", level: L.id, point: pt });
    else if (p.type === "lift") facilities.push({ type: "lift", name: "Lift", level: L.id, point: pt });
    else if (p.type === "atm") facilities.push({ type: "atm", name: p.name || "Cash machine", level: L.id, point: pt });
  }
  // One marker per facility type per spot.
  const fac = [];
  for (const f of facilities) if (!fac.some((g) => g.type === f.type && g.level === f.level && Math.hypot((g.point[0] - f.point[0]) * 69000, (g.point[1] - f.point[1]) * 111000) < 8)) fac.push(f);
  return { units, outlines, facilities: fac, regions, used };
}
