// 3D venue map: a shopping centre or market, level by level, with every unit
// we can place from a source. Data comes from data/3d-maps/<slug>.json (see
// data/3d-maps/SCHEMA.md), embedded in the page as JSON. The markup lives in
// src/components/VenueMap3D.astro.
import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type LonLat = [number, number];
/** `elevation`: the floor's real height in metres. When every level has one, the all-levels view stacks floors at true height. */
interface Level { id: string; name: string; order: number; elevation?: number; /** Hidden in the true-height view (malls below the street). */ underground?: boolean }
interface Outline { level: string; kind: "building" | "mall" | "open" | "water"; polygon: LonLat[]; holes?: LonLat[][] }
interface Unit {
  name: string; category: string; level: string; unit?: string;
  polygon?: LonLat[]; point?: LonLat; url?: string;
  /** Anchor of this unit's entry in the article the map sits in: it is one of our picks. */
  pick?: string;
  /** One line for the card: dates, days or how to use the place. */
  note?: string;
  /** Last day (YYYY-MM-DD) of a temporary market or event; it drops off the map after that. */
  until?: string;
}
interface Facility { type: string; name: string; level: string; point: LonLat }
/** A numbered stop on a trail through the venue (data/3d-maps/trails/<article>.json), drawn on every level. */
interface TrailStop { n: number; name: string; note?: string; level: string; point: LonLat; anchor?: string }
interface ContextRoad { name?: string; kind: "main" | "street" | "lane" | "pedestrian" | "path" | "towpath"; line: LonLat[]; bridge?: boolean }
interface ContextLabel { text: string; kind: "area" | "bridge" | "pointer" | "water" | "park" | "station"; point: LonLat; dir?: "up" | "down" | "left" | "right" | "up-left" | "up-right" | "down-left" | "down-right"; href?: string; /** Show in one view only: "3d" (true-height) or "levels" (a single level). */ view?: "3d" | "levels"; /** Metres above the street, for a label on something tall (a chimney top). */ height?: number }
/** Streets, bridges and railway round the venue, from OpenStreetMap, so a reader can get their bearings. */
/** A point with a height in metres: [lon, lat, h]. */
type LonLatH = [number, number, number];
type Material3D = "slate" | "brick" | "glass";
/** Buildings and structures drawn in the 3D view only. Heights are metres above the venue's main level. */
/** colour, material and roof come from OpenStreetMap's building:colour, building:material and roof:colour. */
interface ContextBuilding { name?: string; polygon: LonLat[]; height: number; base?: number; colour?: string; material?: string; roof?: string; /** Drawn translucent, so the floors and shops inside show through. */ seeThrough?: boolean }
/** A tall round chimney: a slightly tapering fluted column with a darker cap ring. A lift, when given, is a glass
 *  shaft rising inside it from `from` to the top and a glass cab standing on the rim up to `top`; the chimney is
 *  then drawn translucent so the shaft shows. */
interface Chimney { centre: LonLat; radius: number; height: number; base?: number; colour?: string; lift?: { from: number; top: number } }
interface ContextSurface { kind: Material3D; strip: [LonLatH[], LonLatH[]] }
interface ContextTri { kind: Material3D; pts: [LonLatH, LonLatH, LonLatH] }
/** Vertical walls round a ring; a ring point's third value, when given, is the wall top there. */
interface ContextWall { kind: Material3D; base: number; top?: number; ring: (LonLat | LonLatH)[] }
interface Gasholder {
  centre: LonLat; radius: number; height: number; columns: number; tiers: number; base?: number;
  core?: { centre: LonLat; radius: number; height: number }; park?: boolean;
}
/** An observation wheel: a and b are the two ends of its footprint along the rim, land is a point on the
 *  side its A-frame stands. period is seconds per turn in the animation. */
interface Wheel { a: LonLat; b: LonLat; land: LonLat; radius: number; hub: number; capsules: number; period: number }
interface VenueContext {
  roads?: ContextRoad[]; rail?: { line: LonLat[]; bridge?: boolean }[]; labels?: ContextLabel[];
  /** Parks, gardens and grass, drawn flat under the streets on every view. */
  parks?: { kind: "park" | "grass" | "wood"; polygon: LonLat[]; holes?: LonLat[][] }[];
  buildings?: ContextBuilding[]; surfaces?: ContextSurface[]; tris?: ContextTri[]; walls?: ContextWall[]; gasholders?: Gasholder[];
  wheels?: Wheel[]; chimneys?: Chimney[];
}
interface VenueData {
  slug: string; name: string; levels: Level[]; outlines: Outline[];
  units: Unit[]; facilities?: Facility[]; trail?: TrailStop[]; context?: VenueContext;
  /** The level at street height; see streetLevel in SCHEMA.md. */
  streetLevel?: string;
  /** Name of the all-levels view; with level elevations it is a true-height 3D view. */
  allName?: string;
  /** Draw buildings with window façades (glass towers, brick, stone) instead of plain blocks. */
  facades?: boolean;
  /** "all": open on the all-levels (true-height 3D) view instead of the busiest level. */
  defaultView?: "all";
  /** Outline of a building drawn see-through: shops inside it stay visible in the true-height view, at their floor's height. */
  interior3d?: LonLat[];
  /** Opening view: where it looks, how many metres it takes in, and the bearing it looks from (degrees; 0 = from the south, 180 = from the north). */
  home?: { centre: LonLat; span?: number; azimuth?: number };
}

export const CATEGORY_COLOURS: Record<string, string> = {
  "Fashion": "#e8697a",
  "Shoes & Accessories": "#a3708f",
  "Beauty & Health": "#d58bd6",
  "Electronics": "#4f8ef7",
  "Home": "#b99470",
  "Department Store": "#8b7cf0",
  "Sports": "#3fb68b",
  "Kids & Toys": "#f4c84a",
  "Food & Drink": "#ff8a4c",
  "Groceries": "#8cc152",
  "Entertainment": "#2bb3c0",
  "Services": "#9aa5b1",
  "Jewellery": "#d4af37",
  "Gifts & Books": "#c97b4a",
  "Market Stall": "#e36d9a",
  "Sights": "#5b6ee1",
  "Hotels": "#7a8f6a",
};
const FALLBACK = "#9aa5b1";

const LEVEL_GAP = 14; // metres between floors in the stacked view
const UNIT_HEIGHT = 3.4;
const ANCHOR_HEIGHT = 5.6; // department stores and other big units stand taller
const ANCHOR_AREA = 2500;
const STALL_RADIUS = 1.5; // a unit known only by its point is drawn as a round stall
const STALL_HEIGHT = 2.2;
const AUTO_LABEL_DIST = 170; // stacked view: names only once the camera is this close
const TILT = 0.82; // radians from straight down for the 3D view

const svg = (body: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const ICONS: Record<string, string> = {
  toilets: `<b>WC</b>`,
  lift: svg(`<rect x="5" y="2.5" width="14" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 5.5l3.2 4.3H8.8zM12 18.5l-3.2-4.3h6.4z" fill="currentColor"/>`),
  escalator: svg(`<path d="M3 19h4.5L16 7.5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`),
  atm: `<b>£</b>`,
  info: `<b class="serif">i</b>`,
  "baby-change": svg(`<path d="M3.5 7.5H11v6h9.5a6 6 0 0 1-6 4.5H9a5.5 5.5 0 0 1-5.5-5.5z" fill="currentColor"/><circle cx="8" cy="20" r="1.8" fill="currentColor"/><circle cx="17" cy="20" r="1.8" fill="currentColor"/>`),
  station: svg(`<rect x="5.5" y="2.5" width="13" height="14" rx="3.5" fill="currentColor"/><rect x="8" y="5.5" width="8" height="4.5" rx="1" fill="var(--vm-fac)"/><circle cx="9" cy="13" r="1.2" fill="var(--vm-fac)"/><circle cx="15" cy="13" r="1.2" fill="var(--vm-fac)"/><path d="M8.5 21.5l2-4.5M15.5 21.5l-2-4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  "car-park": `<b>P</b>`,
  entrance: svg(`<path d="M13 3.5h6.5v17H13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M3.5 12H14M10.5 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`),
};
const FACILITY_NAMES: Record<string, string> = {
  toilets: "Toilets", lift: "Lift", escalator: "Escalator", atm: "Cash machine", info: "Information",
  "baby-change": "Baby change", station: "Station", "car-park": "Car park", entrance: "Entrance",
};
// Toggleable amenity groups. Entrances, stations and car parks always show.
const AMENITIES = [
  { key: "toilets", types: ["toilets"], label: "Toilets", on: true },
  { key: "info", types: ["info"], label: "Information", on: true },
  { key: "lifts", types: ["lift", "escalator"], label: "Lifts and escalators", on: false },
  { key: "atm", types: ["atm"], label: "Cash machines", on: false },
  { key: "baby", types: ["baby-change"], label: "Baby change", on: false },
];

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const tint = (hex: string, amt: number) =>
  new THREE.Color(hex).lerp(new THREE.Color(amt > 0 ? "#ffffff" : "#000000"), Math.abs(amt));
const shortLevel = (l: Level) =>
  l.id.length <= 4 ? l.id : l.name.split(/\s+/).map((w) => w[0]).join("").toUpperCase();
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

export function mountVenueMap(root: HTMLElement) {
  const data: VenueData = JSON.parse(root.querySelector("script[type='application/json']")!.textContent!);
  const today = new Date().toISOString().slice(0, 10);
  data.units = data.units.filter((u) => !u.until || u.until >= today);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const stage = $("[data-vm-stage]");
  const search = $<HTMLInputElement>("[data-vm-search]");
  const results = $("[data-vm-results]");
  const catBar = $("[data-vm-cats]");
  const levelBar = $("[data-vm-levels]");
  const levelName = $("[data-vm-level-name]");
  const amenityBar = $("[data-vm-amenities]");
  const card = $("[data-vm-card]");
  const dir = $("[data-vm-dir]");
  const dirList = $("[data-vm-dir-list]");
  const dirCount = $("[data-vm-dir-count]");
  const needle = $("[data-vm-needle]");
  const hint = $("[data-vm-hint]");
  const toast = $("[data-vm-toast]");

  // ---- projection: lon/lat to local metres around the venue's centre ----
  const all: LonLat[] = [];
  data.units.forEach((u) => (u.polygon ? all.push(...u.polygon) : u.point && all.push(u.point)));
  const lon0 = all.reduce((s, p) => s + p[0], 0) / all.length;
  const lat0 = all.reduce((s, p) => s + p[1], 0) / all.length;
  const mLat = 111320, mLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  // x east, z south (three.js y is up), so north is "up" on screen from the default camera
  const proj = ([lon, lat]: LonLat) => new THREE.Vector2((lon - lon0) * mLon, -(lat - lat0) * mLat);

  const levels = [...data.levels].sort((a, b) => a.order - b.order);
  const levelById = new Map(levels.map((l) => [l.id, l]));
  // Car-park decks stay out of the stacked view; they sit behind one "P" button.
  const isCarPark = (l: Level) => /car ?park/i.test(l.name);
  const stacked = levels.filter((l) => !isCarPark(l));
  const decks = levels.filter(isCarPark);
  const stackIndex = new Map(stacked.map((l, i) => [l.id, i]));

  // ---- renderer ----
  const scene = new THREE.Scene();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    // No WebGL (old device, or graphics switched off): say so rather than spin forever.
    const loading = root.querySelector(".vm-loading");
    if (loading) loading.innerHTML = "This map needs 3D graphics, which this browser has switched off. Try another browser or device.";
    root.classList.add("is-failed");
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = "vm-canvas";
  stage.prepend(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = "vm-labels";
  renderer.domElement.after(labels.domElement);

  const camera = new THREE.PerspectiveCamera(38, 1, 1, 8000);
  const controls = new MapControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.maxPolarAngle = Math.PI * 0.44;
  controls.zoomToCursor = true;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d2c4, 1.5));
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);

  // ---- geometry helpers ----
  // Drawn in x / -z so that after rotating -90deg about x it lands on x / z.
  function ring(poly: LonLat[]) {
    const pts = poly.map(proj);
    if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.01) pts.pop();
    return pts.map((p) => new THREE.Vector2(p.x, -p.y));
  }
  function slab(poly: LonLat[], depth: number, holes: LonLat[][] = []) {
    const shape = new THREE.Shape(ring(poly));
    for (const h of holes) if (h.length >= 3) shape.holes.push(new THREE.Path(ring(h)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }
  // Low glass walls round a building outline: one vertical quad per edge.
  function walls(poly: LonLat[], height: number) {
    const pts = poly.map(proj);
    const pos: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      pos.push(a.x, 0, a.y, b.x, 0, b.y, b.x, height, b.y, a.x, 0, a.y, b.x, height, b.y, a.x, height, a.y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  const OUTLINE_STYLE: Record<Outline["kind"], { colour: string; depth: number; y: number }> = {
    building: { colour: "#e9e3d8", depth: 0.5, y: -0.5 },
    mall: { colour: "#fbfaf6", depth: 0.52, y: -0.48 },
    open: { colour: "#e4ddcf", depth: 0.4, y: -0.5 },
    water: { colour: "#8ec5e6", depth: 0.2, y: -0.8 },
  };

  interface LevelGroup { group: THREE.Group; floors: THREE.MeshStandardMaterial[]; targetY: number; water: THREE.Mesh[] }
  // The level at street height, when the map names one: water and station markers draw there only in the true-height view.
  const streetLevel = data.streetLevel;
  const levelGroups = new Map<string, LevelGroup>();
  for (const l of levels) {
    const group = new THREE.Group();
    scene.add(group);
    levelGroups.set(l.id, { group, floors: [], targetY: 0, water: [] });
  }

  for (const o of data.outlines) {
    const lg = levelGroups.get(o.level);
    if (!lg || o.polygon.length < 3) continue;
    const s = OUTLINE_STYLE[o.kind] ?? OUTLINE_STYLE.building;
    const mat = new THREE.MeshStandardMaterial({
      color: s.colour, roughness: o.kind === "water" ? 0.25 : 0.95, transparent: true, opacity: 1,
    });
    const mesh = new THREE.Mesh(slab(o.polygon, s.depth, o.holes), mat);
    mesh.position.y = s.y;
    mesh.receiveShadow = true;
    lg.group.add(mesh);
    lg.floors.push(mat);
    if (o.kind === "water") lg.water.push(mesh);
    if (o.kind === "building") {
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(slab(o.polygon, 0.5), 20),
        new THREE.LineBasicMaterial({ color: "#b3a994", transparent: true, opacity: 0.9 }),
      );
      edge.position.y = -0.5;
      lg.group.add(edge);
      const wall = new THREE.Mesh(walls(o.polygon, 1.1), new THREE.MeshStandardMaterial({
        color: "#d3cab8", transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false,
      }));
      lg.group.add(wall);
    }
  }

  // ---- context: streets, bridges, railway and orientation labels ----
  // A flat ribbon along a line, one quad per segment, each stretched by half the width at both ends
  // so the joins overlap instead of leaving notches.
  function ribbon(line: LonLat[], width: number) {
    const pts = line.map(proj);
    const pos: number[] = [];
    const h = width / 2;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const d = new THREE.Vector2().subVectors(b, a);
      if (d.length() < 0.01) continue;
      d.normalize();
      const n = new THREE.Vector2(-d.y, d.x).multiplyScalar(h);
      const a2 = a.clone().addScaledVector(d, -h * 0.9), b2 = b.clone().addScaledVector(d, h * 0.9);
      const q = [a2.clone().add(n), a2.clone().sub(n), b2.clone().sub(n), b2.clone().add(n)];
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[k].x, 0, q[k].y);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  const ctx = data.context;
  // Area, bridge and station labels claim their screen space before shop names are placed.
  const ctxReserved: { o: CSS2DObject; half: number }[] = [];
  // Labels shown in one view only (labels[].view): "3d" in the true-height view, "levels" on a single level.
  const viewLabels: { o: CSS2DObject; view: "3d" | "levels" }[] = [];
  // Pointer arrows give a compass direction (up = north); they turn with the map so they keep pointing the right way.
  const pointers: { el: HTMLElement; text: string; bearing: number }[] = [];
  const ARROW8 = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"];
  const BEARING: Record<string, number> = { up: 0, "up-right": 45, right: 90, "down-right": 135, down: 180, "down-left": 225, left: 270, "up-left": 315 };
  let pointerAz = NaN;
  const turnPointers = (azRad: number) => {
    const az = Math.round((azRad * 180) / Math.PI / 45) * 45;
    if (az === pointerAz) return;
    pointerAz = az;
    for (const p of pointers) p.el.textContent = `${ARROW8[(((Math.round((p.bearing + az) / 45)) % 8) + 8) % 8]} ${p.text}`;
  };
  if (ctx) {
    const flat = (colour: string) => new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide });
    const ROAD: Record<ContextRoad["kind"], { w: number; fill: string; edge: string }> = {
      main: { w: 11, fill: "#ffffff", edge: "#c4bba9" },
      street: { w: 7, fill: "#fbf9f4", edge: "#cfc6b4" },
      lane: { w: 4.5, fill: "#f6f2ea", edge: "#d6cdbc" },
      pedestrian: { w: 6, fill: "#f4ecdc", edge: "#d6c8ac" },
      path: { w: 2.6, fill: "#efe6d4", edge: "#d3c6ad" },
      towpath: { w: 3.2, fill: "#d9ccb0", edge: "#bfae8c" },
    };
    // One mesh per colour and height, not one per street: hundreds of separate meshes ran
    // software WebGL out of memory.
    const batches = new Map<string, { colour: string; y: number; order: number; pos: number[] }>();
    const add = (geo: THREE.BufferGeometry, colour: string, y: number, order: number) => {
      const key = `${colour}|${y}|${order}`;
      if (!batches.has(key)) batches.set(key, { colour, y, order, pos: [] });
      const arr = geo.getAttribute("position").array as Float32Array;
      const b = batches.get(key)!;
      for (let i = 0; i < arr.length; i++) b.pos.push(arr[i]);
      geo.dispose();
    };
    // Ground roads first (casing, then fill), then rail, then bridges on top of everything.
    const roads = [...(ctx.roads ?? [])].sort((a, b) => ROAD[a.kind].w - ROAD[b.kind].w);
    // Green spaces sit under the streets: one flat mesh per kind.
    const GREEN = { park: "#c3dfa6", grass: "#d3e8bd", wood: "#a8cf8c" } as const;
    for (const kind of ["grass", "park", "wood"] as const) {
      const geos = (ctx.parks ?? []).filter((p) => p.kind === kind && p.polygon.length >= 4).map((p) => {
        const shape = new THREE.Shape(ring(p.polygon));
        for (const h of p.holes ?? []) if (h.length >= 4) shape.holes.push(new THREE.Path(ring(h)));
        const g = new THREE.ShapeGeometry(shape);
        g.rotateX(-Math.PI / 2);
        for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k);
        return g.index ? g.toNonIndexed() : g;
      });
      if (!geos.length) continue;
      const m = new THREE.Mesh(mergeGeometries(geos), flat(GREEN[kind]));
      m.position.y = kind === "grass" ? -1.24 : -1.22;
      m.renderOrder = 0;
      scene.add(m);
    }
    for (const rd of roads.filter((x) => !x.bridge)) {
      const st = ROAD[rd.kind];
      add(ribbon(rd.line, st.w + 1.6), st.edge, -1.15, 1);
      add(ribbon(rd.line, st.w), st.fill, -1.1, 2);
    }
    for (const rl of ctx.rail ?? []) {
      const y = rl.bridge ? -0.35 : -1.05;
      add(ribbon(rl.line, 5.5), "#8a8f96", y, 3);
      add(ribbon(rl.line, 1.4), "#c9ccd1", y + 0.02, 4);
    }
    for (const rd of roads.filter((x) => x.bridge)) {
      const st = ROAD[rd.kind];
      add(ribbon(rd.line, st.w + 2.4), "#7d6c52", -0.3, 5);
      add(ribbon(rd.line, st.w), "#f3e7cc", -0.27, 6);
    }

    for (const b of batches.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
      const m = new THREE.Mesh(g, flat(b.colour));
      m.position.y = b.y;
      m.renderOrder = b.order;
      scene.add(m);
    }

    // Street names: one label per named main or pedestrian street, on its longest stretch.
    const longest = new Map<string, ContextRoad>();
    const len = (l: LonLat[]) => l.slice(1).reduce((a, p, i) => a + proj(p).distanceTo(proj(l[i])), 0);
    for (const rd of ctx.roads ?? []) {
      if (!rd.name || !(rd.kind === "main" || rd.kind === "pedestrian")) continue;
      const cur = longest.get(rd.name);
      if (!cur || len(rd.line) > len(cur.line)) longest.set(rd.name, rd);
    }
    const ctxLabel = (text: string, cls: string, at: LonLat, y: number, href?: string) => {
      const el = document.createElement(href ? "a" : "span");
      el.className = `vm-ctx ${cls}${href ? " vm-ctx--link" : ""}`;
      el.textContent = text;
      if (href) (el as HTMLAnchorElement).href = href;
      const o = new CSS2DObject(el);
      const p = proj(at);
      o.position.set(p.x, y, p.y);
      scene.add(o);
      return o;
    };
    for (const [name, rd] of longest) {
      if (len(rd.line) < 35) continue;
      ctxLabel(name, "vm-ctx--street", rd.line[Math.floor(rd.line.length / 2)], 0.5);
    }
    for (const l of ctx.labels ?? []) {
      const ARROWS: Record<string, string> = { up: "\u2191", down: "\u2193", left: "\u2190", right: "\u2192", "up-left": "\u2196", "up-right": "\u2197", "down-left": "\u2199", "down-right": "\u2198" };
      const text = l.kind === "pointer" ? `${ARROWS[l.dir ?? "up"]} ${l.text}` : l.text;
      const o = ctxLabel(text, `vm-ctx--${l.kind}`, l.point, l.height ?? (l.kind === "area" ? 9 : l.kind === "park" ? 3 : 1), l.href);
      ctxReserved.push({ o, half: text.length * (l.kind === "area" ? 4.6 : 3.4) + 12 });
      if (l.view) viewLabels.push({ o, view: l.view });
      if (l.kind === "pointer") pointers.push({ el: o.element as HTMLElement, text: l.text, bearing: BEARING[l.dir ?? "up"] });
    }
  }

  // ---- buildings: true-height massing in the 3D view, flat footprints on a single level ----
  const realStack = levels.length > 0 && levels.every((l) => typeof l.elevation === "number");
  const massGroup = new THREE.Group(), footGroup = new THREE.Group();
  massGroup.visible = false;
  scene.add(massGroup, footGroup);
  const spins: { g: THREE.Group; period: number }[] = [];
  if (ctx && (ctx.buildings?.length || ctx.surfaces?.length || ctx.walls?.length || ctx.gasholders?.length || ctx.wheels?.length || ctx.chimneys?.length)) {
    const MAT: Record<Material3D, THREE.Material> = {
      slate: new THREE.MeshStandardMaterial({ color: "#6d737a", roughness: 0.62, metalness: 0.1, side: THREE.FrontSide }),
      brick: new THREE.MeshStandardMaterial({ color: "#b47c5a", roughness: 0.95, side: THREE.DoubleSide }),
      glass: new THREE.MeshStandardMaterial({ color: "#a8d2e4", roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    };
    const v3 = (p: LonLatH | LonLat, h?: number) => { const q = proj([p[0], p[1]]); return new THREE.Vector3(q.x, h ?? (p as LonLatH)[2], q.y); };
    const fromPos = (pos: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    };
    const quad = (pos: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
      for (const p of [a, b, c, a, c, d]) pos.push(p.x, p.y, p.z);
    };
    const byKind = new Map<Material3D, number[]>();
    const posFor = (k: Material3D) => { if (!byKind.has(k)) byKind.set(k, []); return byKind.get(k)!; };
    // Roof strips face upwards whichever way they were drawn, so the underside can take its own colour.
    const up = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).y >= 0;
    for (const s of ctx.surfaces ?? []) {
      const [a, b] = s.strip, pos = posFor(s.kind);
      for (let i = 0; i < Math.min(a.length, b.length) - 1; i++) {
        const p = [v3(a[i]), v3(a[i + 1]), v3(b[i + 1]), v3(b[i])];
        if (up(p[0], p[1], p[2])) quad(pos, p[0], p[1], p[2], p[3]); else quad(pos, p[0], p[3], p[2], p[1]);
      }
    }
    for (const t of ctx.tris ?? []) for (const p of t.pts) { const q = v3(p); posFor(t.kind).push(q.x, q.y, q.z); }
    // Brick walls carry an arcade: a tall arch at yard level and an arched window above, one per bay.
    const arcadePos: number[] = [], arcadeUv: number[] = [];
    const BAY = 6.5;
    for (const w of ctx.walls ?? []) {
      if (w.kind === "brick") {
        let run = 0;
        for (let i = 0; i < w.ring.length - 1; i++) {
          const a = v3(w.ring[i], 0), b = v3(w.ring[i + 1], 0);
          const seg = Math.hypot(b.x - a.x, b.z - a.z), top = w.top ?? w.base + 3;
          const u0 = run / BAY, u1 = (run + seg) / BAY;
          run += seg;
          const P = (p: THREE.Vector3, y: number) => [p.x, y, p.z];
          for (const [p, uv] of [[P(a, w.base), [u0, 0]], [P(b, w.base), [u1, 0]], [P(b, top), [u1, 1]], [P(a, w.base), [u0, 0]], [P(b, top), [u1, 1]], [P(a, top), [u0, 1]]] as [number[], number[]][]) {
            arcadePos.push(...p); arcadeUv.push(...uv);
          }
        }
        continue;
      }
      const pos = posFor(w.kind);
      for (let i = 0; i < w.ring.length - 1; i++) {
        const p = w.ring[i], q = w.ring[i + 1];
        const tp = (p as LonLatH)[2] ?? w.top ?? w.base + 3, tq = (q as LonLatH)[2] ?? w.top ?? w.base + 3;
        quad(pos, v3(p, w.base), v3(q, w.base), v3(q, tq), v3(p, tp));
      }
    }
    if (arcadePos.length) {
      const cv = document.createElement("canvas");
      cv.width = 128; cv.height = 256;
      const c2 = cv.getContext("2d")!;
      c2.fillStyle = "#b47c5a"; c2.fillRect(0, 0, 128, 256);
      const arch = (x: number, y: number, w: number, h: number) => { c2.beginPath(); c2.moveTo(x, y + h); c2.lineTo(x, y + w / 2); c2.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); c2.lineTo(x + w, y + h); c2.closePath(); c2.fill(); };
      c2.fillStyle = "#3d4650"; arch(14, 128, 100, 128); // yard-level arch, ground to about half height
      c2.fillStyle = "#4a535c"; arch(38, 34, 52, 72); // upper-floor window
      c2.fillStyle = "#9a6648"; c2.fillRect(0, 120, 128, 6); // string course between floors
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(arcadePos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(arcadeUv, 2));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide }));
      m.castShadow = m.receiveShadow = true;
      massGroup.add(m);
    }
    for (const [k, pos] of byKind) {
      const g = fromPos(pos);
      const m = new THREE.Mesh(g, MAT[k]);
      m.castShadow = k !== "glass";
      m.receiveShadow = true;
      massGroup.add(m);
      // Slate roofs show a warm soffit from below.
      if (k === "slate") massGroup.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#8c6b53", roughness: 0.8, side: THREE.BackSide })));
    }

    // Other buildings: plain extruded blocks, merged into one mesh.
    const blocks: THREE.BufferGeometry[] = [], feet: THREE.BufferGeometry[] = [];
    for (const b of ctx.buildings ?? []) {
      if (b.polygon.length < 4) continue;
      const g = slab(b.polygon, b.height);
      g.translate(0, b.base ?? 0, 0);
      blocks.push(g.toNonIndexed());
      const f = slab(b.polygon, 0.5);
      f.translate(0, -0.9, 0);
      feet.push(f.toNonIndexed());
    }
    const strip = (g: THREE.BufferGeometry) => { for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k); g.clearGroups(); return g; };
    if (blocks.length && data.facades) {
      buildFacades(ctx.buildings ?? []);
      const fg = mergeGeometries(feet.map(strip));
      fg.computeVertexNormals();
      footGroup.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: "#e6e0d4", roughness: 0.95 })));
    } else if (blocks.length) {
      const g = mergeGeometries(blocks.map(strip));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#ebe6dc", roughness: 0.9 }));
      m.castShadow = m.receiveShadow = true;
      massGroup.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial({ color: "#c2b9a8", transparent: true, opacity: 0.8 })));
      const fg = mergeGeometries(feet.map(strip));
      fg.computeVertexNormals();
      footGroup.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: "#e6e0d4", roughness: 0.95 })));
    }

    // Façades: each wall carries a repeating window texture, one tile per bay and floor, tinted by the
    // building's OpenStreetMap colour. Glass for curtain-walled towers, brick, or stone with punched windows.
    function facadeTexture(kind: "glass" | "brick" | "stone") {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const c = cv.getContext("2d")!;
      const T = 64; // four bays by four floors, so neighbouring panes vary
      let seed = kind.length * 977;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const X = x * T, Y = y * T, r = rnd();
        if (kind === "glass") {
          const g = c.createLinearGradient(X, Y, X + T, Y + T);
          const l = 52 + r * 14;
          g.addColorStop(0, `hsl(205, 30%, ${l + 10}%)`); g.addColorStop(1, `hsl(208, 28%, ${l - 6}%)`);
          c.fillStyle = g; c.fillRect(X, Y, T, T);
          c.fillStyle = "rgba(40, 55, 66, 0.85)"; c.fillRect(X, Y, 3, T); // mullion
          c.fillStyle = "rgba(70, 86, 98, 0.9)"; c.fillRect(X, Y, T, 9); // spandrel at the floor line
          c.fillStyle = "rgba(255, 255, 255, 0.10)"; c.fillRect(X + 6, Y + 14, 10, T - 20); // glint
        } else {
          c.fillStyle = kind === "brick" ? `hsl(18, 42%, ${36 + r * 6}%)` : `hsl(38, 14%, ${80 + r * 5}%)`;
          c.fillRect(X, Y, T, T);
          if (kind === "brick") { c.fillStyle = "rgba(0,0,0,0.08)"; for (let k = 0; k < T; k += 5) c.fillRect(X, Y + k, T, 1); }
          const lit = r > 0.8;
          c.fillStyle = lit ? "#6d7f8c" : "#3f4b55";
          const w = kind === "brick" ? 22 : 30, h = kind === "brick" ? 34 : 36;
          c.fillRect(X + (T - w) / 2, Y + 16, w, h);
          c.fillStyle = kind === "brick" ? "#d9cdb8" : "rgba(0,0,0,0.15)";
          c.fillRect(X + (T - w) / 2 - 2, Y + 13, w + 4, 3); // lintel
          c.fillStyle = "rgba(255,255,255,0.25)"; c.fillRect(X + T / 2 - 1, Y + 16, 2, h); // glazing bar
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return tex;
    }
    function buildFacades(list: ContextBuilding[]) {
      // A sky to reflect, so the glass reads as glass rather than flat blue.
      const pm = new THREE.PMREMGenerator(renderer);
      const sky = new THREE.Scene();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "varying vec3 p; void main(){ float h = clamp(p.y,-1.0,1.0); vec3 top = vec3(0.42,0.62,0.86); vec3 hor = vec3(0.86,0.9,0.94); vec3 gnd = vec3(0.55,0.53,0.5); gl_FragColor = vec4(h > 0.0 ? mix(hor, top, pow(h,0.6)) : mix(hor, gnd, pow(-h,0.4)), 1.0); }",
      }));
      sky.add(dome);
      const env = pm.fromScene(sky, 0.02).texture;
      pm.dispose();
      const BAY = { glass: 3, brick: 3.2, stone: 3.4 }, FLOOR = { glass: 4, brick: 3.4, stone: 3.6 };
      type Kind = keyof typeof BAY;
      const walls = new Map<string, { kind: Kind; see: boolean; pos: number[]; uv: number[]; col: number[] }>();
      const roofs: THREE.BufferGeometry[] = [];
      const roofCols: number[] = [];
      const seeRoofs: THREE.BufferGeometry[] = [];
      const white = new THREE.Color("#ffffff");
      const tint = (css: string | undefined, k: Kind) => {
        if (!css) return white;
        try { return new THREE.Color(css).lerp(white, k === "glass" ? 0.55 : 0.4); } catch { return white; }
      };
      for (const b of list) {
        if (b.polygon.length < 4) continue;
        const mat = (b.material ?? "").toLowerCase();
        // A stated stone or concrete wins over height, so Tower Bridge is not drawn as an office tower.
        const kind: Kind = mat.includes("brick") ? "brick" : /stone|granite|concrete|masonry|plaster/.test(mat) ? "stone" : mat.includes("glass") || mat.includes("metal") || mat.includes("steel") || b.height >= 40 ? "glass" : "stone";
        const wkey = kind + (b.seeThrough ? "|see" : "");
        if (!walls.has(wkey)) walls.set(wkey, { kind, see: !!b.seeThrough, pos: [], uv: [], col: [] });
        const w = walls.get(wkey)!;
        const col = tint(kind === "brick" ? undefined : b.colour, kind);
        const pts = b.polygon.map(proj);
        if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.01) pts.pop();
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cz = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        const y0 = b.base ?? 0, y1 = b.height;
        let run = 0;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], c = pts[(i + 1) % pts.length];
          const len = a.distanceTo(c);
          if (len < 0.05) continue;
          // Wind each quad so its normal faces away from the building's centre.
          const nx = c.y - a.y, nz = -(c.x - a.x);
          const out = nx * ((a.x + c.x) / 2 - cx) + nz * ((a.y + c.y) / 2 - cz) >= 0;
          const [p, q] = out ? [a, c] : [c, a];
          const u0 = run / BAY[kind], u1 = (run + len) / BAY[kind], v0 = y0 / FLOOR[kind], v1 = y1 / FLOOR[kind];
          const [ua, ub] = out ? [u0, u1] : [u1, u0];
          const V: [number, number, number, number, number][] = [
            [p.x, y0, p.y, ua, v0], [q.x, y1, q.y, ub, v1], [q.x, y0, q.y, ub, v0],
            [p.x, y0, p.y, ua, v0], [p.x, y1, p.y, ua, v1], [q.x, y1, q.y, ub, v1],
          ];
          for (const [x, y, z, u, v] of V) { w.pos.push(x, y, z); w.uv.push(u, v); w.col.push(col.r, col.g, col.b); }
          run += len;
        }
        const roof = slab(b.polygon, 0.01);
        roof.translate(0, y1 - 0.01, 0);
        const rg = strip(roof.toNonIndexed());
        if (b.seeThrough) { seeRoofs.push(rg); continue; }
        const rc = new THREE.Color(b.roof ? b.roof : kind === "brick" ? "#6f6a66" : "#a7abae");
        for (let i = 0; i < rg.getAttribute("position").count; i++) roofCols.push(rc.r, rc.g, rc.b);
        roofs.push(rg);
      }
      for (const { kind, see, ...w } of walls.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(w.pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(w.uv, 2));
        g.setAttribute("color", new THREE.Float32BufferAttribute(w.col, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
          map: facadeTexture(kind), vertexColors: true,
          roughness: kind === "glass" ? 0.22 : 0.9, metalness: kind === "glass" ? 0.45 : 0,
          ...(kind === "glass" ? { envMap: env, envMapIntensity: 0.9 } : {}), side: see ? THREE.DoubleSide : THREE.FrontSide,
          ...(see ? { transparent: true, opacity: 0.45, depthWrite: false } : {}),
        }));
        m.castShadow = !see;
        m.receiveShadow = true;
        if (see) m.renderOrder = 8;
        massGroup.add(m);
      }
      // See-through roofs: a faint tinted plane, so the floors below read through it.
      if (seeRoofs.length) {
        const m = new THREE.Mesh(mergeGeometries(seeRoofs), new THREE.MeshStandardMaterial({ color: "#7a5a48", roughness: 0.9, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
        m.geometry.computeVertexNormals();
        m.renderOrder = 8;
        massGroup.add(m);
      }
      if (roofs.length) {
        const g = mergeGeometries(roofs);
        g.setAttribute("color", new THREE.Float32BufferAttribute(roofCols, 3));
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
        m.castShadow = m.receiveShadow = true;
        massGroup.add(m);
      }
      // Docks reflect the same sky.
      for (const lg of levelGroups.values()) for (const w of lg.water) {
        const wm = w.material as THREE.MeshStandardMaterial;
        wm.color.set('#6d9fc0'); wm.roughness = 0.12; wm.metalness = 0.25; wm.envMap = env; wm.envMapIntensity = 0.8; wm.needsUpdate = true;
      }
    }

    // Gasholders: cast-iron guide frames (columns, girder rings, cross-bracing), some with flats inside.
    const iron: THREE.BufferGeometry[] = [], cores: THREE.BufferGeometry[] = [], brace: number[] = [];
    for (const gh of ctx.gasholders ?? []) {
      const c = proj(gh.centre), base = gh.base ?? 0, n = gh.columns;
      const col = (i: number) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector2(c.x + Math.cos(a) * gh.radius, c.y + Math.sin(a) * gh.radius); };
      for (let i = 0; i < n; i++) {
        const p = col(i);
        const g = new THREE.CylinderGeometry(0.45, 0.55, gh.height, 8);
        g.translate(p.x, base + gh.height / 2, p.y);
        iron.push(g.toNonIndexed());
      }
      for (let k = 1; k <= gh.tiers; k++) {
        const y = base + (gh.height * k) / gh.tiers;
        const ring = new THREE.CylinderGeometry(gh.radius + 0.3, gh.radius + 0.3, k === gh.tiers ? 1.6 : 1.1, n * 2, 1, true);
        ring.translate(c.x, y - 0.6, c.y);
        iron.push(ring.toNonIndexed());
        const y0 = base + (gh.height * (k - 1)) / gh.tiers;
        for (let i = 0; i < n; i++) {
          const a = col(i), b = col(i + 1);
          brace.push(a.x, y0, a.y, b.x, y, b.y, b.x, y0, b.y, a.x, y, a.y);
        }
      }
      if (gh.core) {
        const k = proj(gh.core.centre);
        const g = new THREE.CylinderGeometry(gh.core.radius, gh.core.radius, gh.core.height, 40);
        g.translate(k.x, base + gh.core.height / 2, k.y);
        cores.push(g.toNonIndexed());
      }
      if (gh.park) {
        const lawn = new THREE.Mesh(new THREE.CircleGeometry(gh.radius - 0.8, 48), new THREE.MeshStandardMaterial({ color: "#9cc77c", roughness: 1 }));
        lawn.rotation.x = -Math.PI / 2;
        lawn.position.set(c.x, base + 0.08, c.y);
        lawn.receiveShadow = true;
        const canopy = new THREE.Mesh(new THREE.CylinderGeometry(gh.radius * 0.72, gh.radius * 0.72, 3, 48, 1, true), new THREE.MeshStandardMaterial({ color: "#d8dde1", roughness: 0.15, metalness: 0.7, side: THREE.DoubleSide }));
        canopy.position.set(c.x, base + 1.5, c.y);
        massGroup.add(lawn, canopy);
      }
      const ring = new THREE.RingGeometry(gh.radius - 0.6, gh.radius + 0.6, 48);
      ring.rotateX(-Math.PI / 2);
      ring.translate(c.x, -0.85, c.y);
      footGroup.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: "#9aa3aa", side: THREE.DoubleSide })));
      if (gh.core) {
        const k = proj(gh.core.centre);
        const disc = new THREE.CircleGeometry(gh.core.radius, 40);
        disc.rotateX(-Math.PI / 2);
        disc.translate(k.x, -0.88, k.y);
        footGroup.add(new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: "#e6e0d4" })));
      }
    }
    if (iron.length) {
      const m = new THREE.Mesh(mergeGeometries(iron.map(strip)), new THREE.MeshStandardMaterial({ color: "#8f9aa2", roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide }));
      m.geometry.computeVertexNormals();
      m.castShadow = true;
      massGroup.add(m);
      massGroup.add(new THREE.LineSegments(fromPos(brace), new THREE.LineBasicMaterial({ color: "#7b858d" })));
    }
    if (cores.length) {
      const m = new THREE.Mesh(mergeGeometries(cores.map(strip)), new THREE.MeshStandardMaterial({ color: "#c9cccd", roughness: 0.5, metalness: 0.3 }));
      m.geometry.computeVertexNormals();
      m.castShadow = m.receiveShadow = true;
      massGroup.add(m);
    }
  }

  // Chimneys: white fluted columns tapering slightly, with a darker ring under the rim.
  if (ctx?.chimneys?.length) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 8;
    const c2 = cv.getContext("2d")!;
    for (let x = 0; x < 256; x++) {
      // One flute per 16 px: a shaded hollow between two lit ridges.
      const k = Math.cos(((x % 16) / 16) * Math.PI * 2);
      const l = 86 + k * 7;
      c2.fillStyle = `hsl(40, 12%, ${l}%)`;
      c2.fillRect(x, 0, 1, 8);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (const ch of ctx.chimneys) {
      const c = proj(ch.centre), base = ch.base ?? 0, h = ch.height - base;
      const lift = ch.lift;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(ch.radius * 0.9, ch.radius, h, 48, 1, true),
        new THREE.MeshStandardMaterial({
          map: tex, color: ch.colour ?? "#ffffff", roughness: 0.7, side: THREE.DoubleSide,
          ...(lift ? { transparent: true, opacity: 0.5, depthWrite: false } : {}),
        }),
      );
      body.position.set(c.x, base + h / 2, c.y);
      body.castShadow = !lift;
      if (lift) body.renderOrder = 9;
      // A darker band just under the rim, and the rim itself.
      const capR = ch.radius * 0.9;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(capR + 0.15, capR + 0.15, 2.2, 48, 1, true), new THREE.MeshStandardMaterial({ color: "#8d8780", roughness: 0.8, side: THREE.DoubleSide }));
      band.position.set(c.x, ch.height - 2.6, c.y);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(capR, 0.35, 6, 48), new THREE.MeshStandardMaterial({ color: "#6f6a64", roughness: 0.8 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(c.x, ch.height, c.y);
      massGroup.add(body, band, rim);
      if (lift) {
        const glass = new THREE.MeshStandardMaterial({ color: "#bfe1f0", roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.75 });
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, ch.height - lift.from, 16), new THREE.MeshStandardMaterial({ color: "#3d4954", roughness: 0.5, metalness: 0.4 }));
        shaft.position.set(c.x, lift.from + (ch.height - lift.from) / 2, c.y);
        const cabH = Math.max(2.5, lift.top - ch.height);
        const cab = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.55, capR * 0.55, cabH, 32), glass);
        cab.position.set(c.x, lift.top - cabH / 2, c.y);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(capR * 0.6, capR * 0.6, 0.4, 32), new THREE.MeshStandardMaterial({ color: "#e9ecee", roughness: 0.35, metalness: 0.6 }));
        roof.position.set(c.x, lift.top + 0.2, c.y);
        shaft.castShadow = cab.castShadow = true;
        massGroup.add(shaft, cab, roof);
      }
      // On a single level: the chimney seen from above, a ring.
      const ring = new THREE.RingGeometry(ch.radius * 0.75, ch.radius, 40);
      ring.rotateX(-Math.PI / 2);
      ring.translate(c.x, -0.85, c.y);
      footGroup.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: "#b9b3aa", side: THREE.DoubleSide })));
    }
  }

  // Observation wheels: rim, cables, capsules and hub turning on an A-frame.
  for (const w of ctx?.wheels ?? []) {
    const pa = proj(w.a), pb = proj(w.b), pl = proj(w.land);
    const c = pa.clone().add(pb).multiplyScalar(0.5), d = pb.clone().sub(pa).normalize();
    const holder = new THREE.Group();
    holder.position.set(c.x, w.hub, c.y);
    const th = Math.atan2(-d.y, d.x);
    holder.rotation.y = th;
    // Local z is the axle; the A-frame stands on the land side of it.
    const side = Math.sign((pl.x - c.x) * Math.sin(th) + (pl.y - c.y) * Math.cos(th)) || 1;
    const steel = new THREE.MeshStandardMaterial({ color: "#e9ecee", roughness: 0.35, metalness: 0.6 });
    const spin = new THREE.Group();
    const R = w.radius;
    for (const [z, tube, rr] of [[0, 0.9, R], [2.6, 0.45, R - 2.2], [-2.6, 0.45, R - 2.2]] as const) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(rr, tube, 8, 128), steel);
      t.position.z = z; t.castShadow = true; spin.add(t);
    }
    const cable: number[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, z = i % 2 ? 7 : -7;
      cable.push(0, 0, z, Math.cos(a) * (R - 2.2), Math.sin(a) * (R - 2.2), z * 0.37);
    }
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2, b = ((i + 1) / 96) * Math.PI * 2;
      cable.push(Math.cos(a) * R, Math.sin(a) * R, 0, Math.cos(b) * (R - 2.2), Math.sin(b) * (R - 2.2), i % 2 ? 2.6 : -2.6);
    }
    const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.Float32BufferAttribute(cable, 3));
    spin.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: "#b9c0c6" })));
    const glass = new THREE.MeshStandardMaterial({ color: "#cfe6f2", roughness: 0.1, metalness: 0.3 });
    const pod = new THREE.SphereGeometry(1, 16, 10); pod.scale(2.1, 2.1, 4.2);
    for (let i = 0; i < w.capsules; i++) {
      const a = (i / w.capsules) * Math.PI * 2, m = new THREE.Mesh(pod, glass);
      m.position.set(Math.cos(a) * (R + 2.4), Math.sin(a) * (R + 2.4), 0); m.castShadow = true; spin.add(m);
    }
    holder.add(spin);
    const hubG = new THREE.CylinderGeometry(2.4, 2.4, 18, 20); hubG.rotateX(Math.PI / 2);
    holder.add(new THREE.Mesh(hubG, steel));
    // The A-frame: two legs from the bank, splayed along the rim, meeting at the ends of the hub.
    for (const sx of [-1, 1]) {
      const from = new THREE.Vector3(sx * 0.62 * R, -w.hub, side * 0.55 * R), to = new THREE.Vector3(0, 0, side * 8);
      const len = from.distanceTo(to), leg = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, len, 10), steel);
      leg.position.copy(from).add(to).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      leg.castShadow = true; holder.add(leg);
    }
    massGroup.add(holder);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) spins.push({ g: spin, period: w.period });
    // Street level: the rim seen from above, a thin bar along the river.
    const bar = new THREE.PlaneGeometry(2 * R + 8, 9); bar.rotateX(-Math.PI / 2); bar.rotateY(th); bar.translate(c.x, -0.85, c.y);
    footGroup.add(new THREE.Mesh(bar, new THREE.MeshBasicMaterial({ color: "#9aa3aa" })));
  }

  // ---- units ----
  interface UnitRec {
    unit: Unit; slug: string; mesh: THREE.Mesh; top: THREE.MeshStandardMaterial; side: THREE.MeshStandardMaterial;
    edges: THREE.LineSegments; base: string; label: CSS2DObject; centre: THREE.Vector3; height: number; area: number; inside: boolean;
    /** On a map with a see-through interior (Battersea): outside it and under no opaque building (a railway arch, a shop in a see-through block): shown and named in the true-height view. */
    open: boolean;
  }
  // Shops inside a see-through building (interior3d) stay on show in the true-height view.
  const interior = data.interior3d?.map(proj) ?? null;
  const inInterior = (p: THREE.Vector2) => {
    if (!interior) return false;
    let c = false;
    for (let i = 0, j = interior.length - 1; i < interior.length; j = i++) {
      const a = interior[i], b = interior[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const ringHas = (ring: THREE.Vector2[], p: THREE.Vector2) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  const opaque = (ctx?.buildings ?? []).filter((b) => !b.seeThrough).map((b) => b.polygon.map(proj));
  const underOpaque = (p: THREE.Vector2) => opaque.some((r) => ringHas(r, p));
  const unitRecs: UnitRec[] = [];
  const meshToRec = new Map<THREE.Object3D, UnitRec>();
  const slugSeen = new Map<string, number>();

  for (const u of data.units) {
    const lg = levelGroups.get(u.level);
    if (!lg) continue;
    const base = CATEGORY_COLOURS[u.category] ?? FALLBACK;
    const top = new THREE.MeshStandardMaterial({ color: tint(base, 0.32), roughness: 0.75, transparent: true });
    const side = new THREE.MeshStandardMaterial({ color: tint(base, -0.06), roughness: 0.9, transparent: true });
    let geo: THREE.BufferGeometry, mats: THREE.Material[];
    let centre: THREE.Vector2, height = UNIT_HEIGHT, area = 7;
    if (u.polygon && u.polygon.length >= 3) {
      const pts = u.polygon.map(proj);
      // Area-weighted centroid: a vertex average drifts towards whichever side has more corners.
      let a2 = 0, cx = 0, cy = 0;
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[i], p1 = pts[(i + 1) % pts.length], k = p0.x * p1.y - p1.x * p0.y;
        a2 += k; cx += (p0.x + p1.x) * k; cy += (p0.y + p1.y) * k;
      }
      area = Math.abs(a2 / 2);
      centre = Math.abs(a2) > 1e-6 ? new THREE.Vector2(cx / (3 * a2), cy / (3 * a2))
        : pts.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(pts.length);
      if (u.point) centre = proj(u.point); // the source marker sits inside the unit, even an L-shaped one
      if (area > ANCHOR_AREA || u.category === "Department Store") height = ANCHOR_HEIGHT;
      geo = slab(u.polygon, height);
      mats = [top, side]; // ExtrudeGeometry groups: 0 caps, 1 sides
    } else if (u.point) {
      centre = proj(u.point);
      height = STALL_HEIGHT;
      geo = new THREE.CylinderGeometry(STALL_RADIUS, STALL_RADIUS, STALL_HEIGHT, 18);
      geo.translate(centre.x, STALL_HEIGHT / 2, centre.y);
      mats = [side, top, top]; // CylinderGeometry groups: 0 side, 1 top, 2 bottom
    } else continue;
    const mesh = new THREE.Mesh(geo, mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 25),
      new THREE.LineBasicMaterial({ color: tint(base, -0.35), transparent: true, opacity: 0.35 }),
    );
    mesh.add(edges);
    lg.group.add(mesh);

    const el = document.createElement("span");
    el.className = u.pick ? "vm-label is-pick" : "vm-label";
    el.innerHTML = `<i style="--c:${base}"></i>${esc(u.name)}`;
    const label = new CSS2DObject(el);
    label.position.set(centre.x, height + 1.2, centre.y);
    label.visible = false;
    lg.group.add(label);

    let slug = slugify(u.name);
    const n = (slugSeen.get(slug) ?? 0) + 1;
    slugSeen.set(slug, n);
    if (n > 1) slug = `${slug}-${slugify(u.level)}`;
    const rec: UnitRec = { unit: u, slug, mesh, top, side, edges, base, label, centre: new THREE.Vector3(centre.x, 0, centre.y), height, area, inside: inInterior(centre), open: !!interior && !inInterior(centre) && !underOpaque(centre) };
    unitRecs.push(rec);
    meshToRec.set(mesh, rec);
  }
  // Dev only: lets the headless screenshot script place the camera.
  if (import.meta.env.DEV) (root as any).__vm = { camera, controls, THREE, units: () => unitRecs.map((r) => ({ name: r.unit.name, level: r.unit.level, x: r.centre.x, z: r.centre.z })), stop: () => { anim = null; } };
  // Labels go to our picks first, then the biggest units.
  const byArea = [...unitRecs].sort((a, b) => Number(!!b.unit.pick) - Number(!!a.unit.pick) || b.area - a.area);

  // ---- facilities ----
  interface FacRec { f: Facility; obj: CSS2DObject; el: HTMLElement; centre: THREE.Vector3 }
  const facRecs: FacRec[] = [];
  for (const f of data.facilities ?? []) {
    const lg = levelGroups.get(f.level);
    if (!lg || !f.point) continue;
    const c = proj(f.point);
    // Side-by-side men's and women's toilets (or a bank of lifts) read better as one badge.
    if (facRecs.some((o) => o.f.type === f.type && o.f.level === f.level && Math.hypot(o.centre.x - c.x, o.centre.z - c.y) < 12)) continue;
    const el = document.createElement("button");
    el.type = "button";
    el.className = `vm-fac vm-fac--${f.type}`;
    el.innerHTML = ICONS[f.type] ?? `<b>${esc((f.type[0] ?? "?").toUpperCase())}</b>`;
    el.title = f.name;
    el.setAttribute("aria-label", f.name);
    const obj = new CSS2DObject(el);
    obj.position.set(c.x, 1.4, c.y);
    lg.group.add(obj);
    const rec = { f, obj, el, centre: new THREE.Vector3(c.x, 0, c.y) };
    el.addEventListener("click", (e) => { e.stopPropagation(); selectFacility(rec, false); });
    facRecs.push(rec);
  }

  // ---- trail stops: numbered pins, in the scene rather than a level so they show on every floor ----
  for (const s of data.trail ?? []) {
    const c = proj(s.point);
    const el = document.createElement("button");
    el.type = "button";
    el.className = "vm-stop";
    el.textContent = String(s.n);
    el.title = `${s.n}. ${s.name}`;
    el.setAttribute("aria-label", `Stop ${s.n}: ${s.name}`);
    const obj = new CSS2DObject(el);
    obj.position.set(c.x, 6, c.y);
    obj.renderOrder = 10;
    scene.add(obj);
    ctxReserved.push({ o: obj, half: 15 });
    el.addEventListener("click", (e) => { e.stopPropagation(); selectStop(s, new THREE.Vector3(c.x, 0, c.y)); });
  }

  // Pulsing ring under whatever is selected.
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.82, 1, 64),
    new THREE.MeshBasicMaterial({ color: getComputedStyle(root).getPropertyValue("--vm-accent").trim() || "#d6392f", transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
  );
  halo.rotateX(-Math.PI / 2);
  halo.visible = false;
  halo.renderOrder = 2;
  let haloRadius = 6;

  // ---- framing ----
  const box = new THREE.Box3();
  for (const r of unitRecs) if (stackIndex.has(r.unit.level)) box.expandByObject(r.mesh);
  if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(100, 10, 100));
  // A map can name where its opening view looks (home.centre) and how much it takes in (home.span, metres).
  const homeAt = data.home ? proj(data.home.centre) : null;
  const centre0 = homeAt ? new THREE.Vector3(homeAt.x, 0, homeAt.y) : box.getCenter(new THREE.Vector3()).setY(0);
  const size = box.getSize(new THREE.Vector3());
  const span = data.home?.span ?? Math.max(size.x, size.z, 60);
  controls.minDistance = 12;
  controls.maxDistance = span * (data.trail ? 4.5 : 3);
  sun.position.set(centre0.x - span * 0.4, span * 0.9, centre0.z + span * 0.25);
  sun.target.position.copy(centre0);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -span * 0.75;
  sc.right = sc.top = span * 0.75;
  sc.near = 1; sc.far = span * 3;
  sc.updateProjectionMatrix();

  // ---- camera animation ----
  let anim: { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; dur: number; done?: () => void } | null = null;
  function animateCamera(p1: THREE.Vector3, t1: THREE.Vector3, dur = 850, done?: () => void) {
    anim = { p0: camera.position.clone(), p1, t0: controls.target.clone(), t1, start: performance.now(), dur, done };
  }
  let mode3d = true;
  function flyTo(target: THREE.Vector3, dist: number, azimuth = controls.getAzimuthalAngle(), dur?: number) {
    const offset = new THREE.Vector3().setFromSphericalCoords(dist, mode3d ? TILT : 0.0001, azimuth);
    animateCamera(target.clone().add(offset), target.clone(), dur);
  }
  const fitDistance = () => {
    const fit = span / (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.min(camera.aspect, 1);
    return fit * (activeLevel === "all" ? 0.75 : 0.62) * (camera.aspect < 1 ? (data.trail ? 2.1 : 1.3) : 1); // a trail needs its end stops in view on a phone
  };
  const levelY = () => (activeLevel === "all" && !realStack ? (stacked.length - 1) * LEVEL_GAP * 0.4 : 0);
  const homeAz = ((data.home?.azimuth ?? 0) * Math.PI) / 180;
  const home = (dur?: number) => flyTo(centre0.clone().setY(levelY()), fitDistance(), homeAz, dur);
  controls.addEventListener("start", () => { anim = null; hideHint(); });

  // ---- state ----
  // Open on the level with the most units; the stacked view hides lower floors under upper ones.
  const unitCount = (id: string) => data.units.filter((u) => u.level === id).length;
  const mainLevel = stacked.length > 1 ? [...stacked].sort((a, b) => unitCount(b.id) - unitCount(a.id))[0].id : stacked[0]?.id ?? "all";
  // A map can open on its true-height 3D view instead (defaultView "all").
  const startLevel = data.defaultView === "all" && (stacked.length > 1 || realStack) ? "all" : mainLevel;
  let activeLevel: string = startLevel;
  const activeCats = new Set<string>();
  const amenitiesOn = new Set(AMENITIES.filter((a) => a.on).flatMap((a) => a.types));
  let selected: UnitRec | null = null;
  let selectedFac: FacRec | null = null;
  let hovered: UnitRec | null = null;
  let labelsDirty = true;

  const PICKS = "__picks";
  const catMatch = (r: UnitRec) => {
    if (activeCats.has(PICKS) && !r.unit.pick) return false;
    const n = activeCats.size - (activeCats.has(PICKS) ? 1 : 0);
    return !n || activeCats.has(r.unit.category);
  };
  const levelShown = (id: string) => activeLevel === "all" ? stackIndex.has(id) : activeLevel === id;

  function applyState() {
    for (const v of viewLabels) v.o.visible = (v.view === "3d") === (activeLevel === "all");
    for (const l of levels) {
      const lg = levelGroups.get(l.id)!;
      // In the true-height view, malls below the street hide, and water draws on the street level only,
      // so docks on many levels do not stack into terraces.
      const trueAll = realStack && activeLevel === "all";
      lg.group.visible = levelShown(l.id) && !(trueAll && l.underground);
      lg.water.forEach((w) => (w.visible = !(trueAll && streetLevel && l.id !== streetLevel)));
      lg.targetY = activeLevel !== "all" ? 0 : realStack ? l.elevation! : (stackIndex.get(l.id) ?? 0) * LEVEL_GAP;
      // In the stacked view the upper floors turn to glass so the ones below show through.
      const glass = activeLevel === "all" && !realStack && (stackIndex.get(l.id) ?? 0) > 0;
      lg.floors.forEach((m) => { m.opacity = glass ? 0.55 : 1; m.depthWrite = !glass; });
    }
    for (const r of unitRecs) {
      const on = catMatch(r);
      const isSel = r === selected;
      r.top.color.copy(on ? tint(r.base, isSel ? 0.12 : 0.32) : new THREE.Color("#e4e0d8"));
      r.side.color.copy(on ? tint(r.base, -0.06) : new THREE.Color("#d6d1c7"));
      r.top.opacity = r.side.opacity = on ? 1 : 0.45;
      r.top.emissive.set(isSel ? r.base : "#000000");
      r.top.emissiveIntensity = isSel ? 0.25 : 0;
      r.edges.visible = on;
      // The true-height view shows buildings from outside; a shop appears only when chosen.
      r.mesh.visible = !(realStack && activeLevel === "all") || isSel || r.inside || r.open;
      r.mesh.castShadow = on;
      r.mesh.scale.y = isSel ? 1.3 : 1;
      r.label.position.y = r.height * r.mesh.scale.y + 1.2;
      (r.label.element as HTMLElement).classList.toggle("is-selected", isSel);
    }
    for (const fr of facRecs) {
      const always = !AMENITIES.some((a) => a.types.includes(fr.f.type));
      fr.obj.visible = levelShown(fr.f.level) && (always || amenitiesOn.has(fr.f.type) || fr === selectedFac)
        // With a see-through building (interior3d) toilets on three floors would stack up in the 3D view; they show per level.
        && (activeLevel !== "all" || ["entrance", "station", ...(data.interior3d ? [] : ["toilets"])].includes(fr.f.type))
        && !(realStack && activeLevel === "all" && streetLevel && fr.f.type === "station" && fr.f.level !== streetLevel);
      fr.el.classList.toggle("is-selected", fr === selectedFac);
    }
    const lvl = levelById.get(activeLevel);
    levelName.textContent = activeLevel === "all" ? data.allName ?? "All levels" : lvl?.name ?? "";
    massGroup.visible = activeLevel === "all";
    footGroup.visible = activeLevel !== "all";
    levelBar.querySelectorAll<HTMLButtonElement>("[data-level]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === activeLevel)));
    if (!dir.hidden) renderDirectory();
    labelsDirty = true;
  }

  // Names: selected and hovered always; others where they fit, biggest units first.
  const tmp = new THREE.Vector3();
  function updateLabels() {
    labelsDirty = false;
    const w = stage.clientWidth, h = stage.clientHeight;
    const taken: number[][] = [];
    for (const c of ctxReserved) {
      c.o.getWorldPosition(tmp).project(camera);
      if (tmp.z < 1 && c.o.visible) { const x = ((tmp.x + 1) / 2) * w, y = ((1 - tmp.y) / 2) * h; taken.push([x - c.half, y - 13, x + c.half, y + 13]); }
    }
    const queue = [selected, hovered, ...byArea].filter((r, i, a): r is UnitRec => !!r && a.indexOf(r) === i);
    for (const r of queue) {
      const forced = r === selected || r === hovered;
      let show = false;
      if (r.mesh.parent!.visible && (forced || catMatch(r))) {
        r.label.getWorldPosition(tmp);
        // In the true-height view the shops are inside their buildings: only the chosen one is named.
        const near = activeLevel !== "all" || (!realStack && camera.position.distanceTo(tmp) < AUTO_LABEL_DIST) || (realStack && r.open && camera.position.distanceTo(tmp) < AUTO_LABEL_DIST * 2.5);
        if (forced || near) {
          tmp.project(camera);
          if (tmp.z < 1 && Math.abs(tmp.x) < 1.02 && Math.abs(tmp.y) < 1.02) {
            const x = ((tmp.x + 1) / 2) * w, y = ((1 - tmp.y) / 2) * h;
            const half = Math.min(r.unit.name.length, 26) * 3.3 + 13;
            const b = [x - half, y - 12, x + half, y + 12];
            if (forced || !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) {
              show = true;
              taken.push(b);
            }
          }
        }
      }
      r.label.visible = show;
      (r.label.element as HTMLElement).classList.toggle("is-auto", show && !forced);
    }
  }

  // ---- selection and the card ----
  const levelLabel = (id: string) => levelById.get(id)?.name ?? id;
  function nearestToilets(from: THREE.Vector3, level: string) {
    const toilets = facRecs.filter((f) => f.f.type === "toilets");
    const same = toilets.filter((f) => f.f.level === level);
    const pool = same.length ? same : toilets;
    let best: FacRec | null = null, bestD = Infinity;
    for (const t of pool) { const d = t.centre.distanceTo(from); if (d < bestD) { bestD = d; best = t; } }
    return best ? { rec: best, metres: Math.max(10, Math.round(bestD / 10) * 10), same: same.length > 0 } : null;
  }
  const closeBtn = `<button type="button" class="vm-icon-btn" data-close aria-label="Close">${svg(`<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`)}</button>`;
  function showCard(html: string) {
    card.innerHTML = html;
    card.hidden = false;
    card.querySelector("[data-close]")?.addEventListener("click", () => select(null));
  }
  function setUrl(slug: string | null) {
    const u = new URL(location.href);
    if (slug) u.searchParams.set("shop", slug); else u.searchParams.delete("shop");
    history.replaceState(null, "", u);
  }
  function placeHalo(group: THREE.Group, at: THREE.Vector3, radius: number) {
    group.add(halo);
    halo.position.set(at.x, 0.15, at.z);
    haloRadius = radius;
    halo.visible = true;
  }

  // Aim a little past the shop, towards the camera, so it sits above the card instead of under it.
  function besideCard(at: THREE.Vector3, dist: number) {
    const az = controls.getAzimuthalAngle();
    const push = dist * (camera.aspect < 1 ? 0.17 : 0.1);
    return at.clone().setY(0).add(new THREE.Vector3(Math.sin(az), 0, Math.cos(az)).multiplyScalar(push));
  }

  function select(r: UnitRec | null, fly = false) {
    selected = r;
    selectedFac = null;
    halo.visible = false;
    if (r) hideHint();
    if (!r) {
      card.hidden = true;
      setUrl(null);
      applyState();
      return;
    }
    if (!levelShown(r.unit.level) || fly || (realStack && activeLevel === "all")) setLevel(r.unit.level, false);
    const u = r.unit;
    const near = nearestToilets(r.centre, u.level);
    const host = u.url ? hostOf(u.url) : "";
    showCard(`
      <div class="vm-card__head">
        <i class="vm-card__dot" style="--c:${r.base}"></i>
        <div class="vm-card__title"><strong>${esc(u.name)}</strong><span>${esc(u.category)} · ${esc(levelLabel(u.level))}${u.unit ? ` · Unit ${esc(u.unit)}` : ""}</span></div>
        ${closeBtn}
      </div>
      ${u.note ? `<p class="vm-card__note">${esc(u.note)}</p>` : ""}
      ${near ? `<button type="button" class="vm-card__row" data-toilets><span class="vm-fac vm-fac--toilets vm-fac--inline">${ICONS.toilets}</span><span>Nearest toilets: ${near.same ? `about ${near.metres} m, same level` : esc(levelLabel(near.rec.f.level))}</span><span class="vm-card__go">Show</span></button>` : ""}
      <div class="vm-card__actions">
        ${u.pick ? `<a class="vm-btn vm-btn--primary" href="${esc(u.pick)}" data-pick>Why we picked it</a>` : ""}
        ${u.url ? `<a class="vm-btn${u.pick ? "" : " vm-btn--primary"}" href="${esc(u.url)}" target="_blank" rel="noopener">${u.pick ? esc(host) : `Shop page on ${esc(host)}`}</a>` : ""}
        <button type="button" class="vm-btn" data-share>Share</button>
      </div>`);
    card.querySelector("[data-toilets]")?.addEventListener("click", () => near && selectFacility(near.rec, true));
    card.querySelector("[data-share]")?.addEventListener("click", () => share(u.name));
    card.querySelector("[data-pick]")?.addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); });
    placeHalo(r.mesh.parent as THREE.Group, r.centre, Math.sqrt(r.area / Math.PI) + 3);
    setUrl(r.slug);
    if (fly) {
      const dist = Math.min(150, Math.max(70, Math.sqrt(r.area) * 2.2 + 40)) * (camera.aspect < 1 ? 1.5 : 1);
      flyTo(besideCard(r.centre, dist), dist);
    }
    applyState();
  }

  function selectFacility(fr: FacRec, fly: boolean) {
    selected = null;
    selectedFac = fr;
    if (!levelShown(fr.f.level) || fly) setLevel(fr.f.level, false);
    showCard(`
      <div class="vm-card__head">
        <span class="vm-fac vm-fac--${fr.f.type} vm-fac--inline">${ICONS[fr.f.type] ?? ""}</span>
        <div class="vm-card__title"><strong>${esc(fr.f.name)}</strong><span>${esc(FACILITY_NAMES[fr.f.type] ?? fr.f.type)} · ${esc(levelLabel(fr.f.level))}</span></div>
        ${closeBtn}
      </div>`);
    placeHalo(levelGroups.get(fr.f.level)!.group, fr.centre, 5);
    setUrl(null);
    if (fly) { const dist = camera.aspect < 1 ? 90 : 60; flyTo(besideCard(fr.centre, dist), dist); }
    applyState();
  }

  function selectStop(s: TrailStop, centre: THREE.Vector3) {
    selected = null;
    selectedFac = null;
    if (!levelShown(s.level) || activeLevel === "all") setLevel(s.level, false);
    showCard(`
      <div class="vm-card__head">
        <span class="vm-stop vm-stop--inline">${s.n}</span>
        <div class="vm-card__title"><strong>${esc(s.name)}</strong><span>${esc(s.note ?? "")}</span></div>
        ${closeBtn}
      </div>
      ${s.anchor ? `<p><a href="${esc(s.anchor)}">Read about this stop</a></p>` : ""}`);
    placeHalo(levelGroups.get(s.level)!.group, centre, 9);
    setUrl(null);
    const dist = camera.aspect < 1 ? 260 : 190;
    flyTo(besideCard(centre, dist), dist);
    applyState();
  }

  async function share(name: string) {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: `${name} at ${data.name}`, url });
      else { await navigator.clipboard.writeText(url); flash("Link copied"); }
    } catch { /* the share sheet was closed */ }
  }
  let toastTimer = 0;
  function flash(msg: string) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast.hidden = true), 1800);
  }

  function setLevel(id: string, reframe = true) {
    if (id === activeLevel) return;
    const was = activeLevel;
    activeLevel = id;
    applyState();
    if (reframe && (id === "all" || was === "all")) home();
  }

  // ---- level switcher ----
  const mkLevelBtn = (id: string, text: string, title: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vm-level";
    b.dataset.level = id;
    b.textContent = text;
    b.title = title;
    b.setAttribute("aria-label", title);
    return b;
  };
  for (const l of [...stacked].reverse()) levelBar.append(mkLevelBtn(l.id, shortLevel(l), l.name));
  // A one-level map with real buildings (South Bank) still gets the true-height 3D view.
  if (stacked.length > 1 || massGroup.children.length > 0) {
    const allBtn = mkLevelBtn("all", "", data.allName ?? "All levels, stacked");
    allBtn.innerHTML = svg(`<path d="M12 3l9 4.5-9 4.5-9-4.5z" fill="currentColor"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`);
    levelBar.prepend(allBtn);
  }
  if (decks.length) {
    const p = document.createElement("button");
    p.type = "button";
    p.className = "vm-level vm-level--p";
    p.textContent = "P";
    p.title = "Car parks";
    p.setAttribute("aria-label", "Car parks");
    p.setAttribute("aria-expanded", "false");
    const wrap = document.createElement("div");
    wrap.className = "vm-decks";
    wrap.hidden = true;
    for (const l of decks) wrap.append(mkLevelBtn(l.id, l.name.replace(/^car park/i, "").trim() || l.id, l.name));
    p.addEventListener("click", () => {
      wrap.hidden = !wrap.hidden;
      p.setAttribute("aria-expanded", String(!wrap.hidden));
    });
    levelBar.append(p, wrap);
  }
  if (levels.length < 2 && !massGroup.children.length) levelBar.hidden = true;
  levelBar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-level]");
    if (b?.dataset.level) setLevel(b.dataset.level);
  });

  // ---- category chips, most common first ----
  const catCount = (c: string) => data.units.filter((u) => u.category === c).length;
  const cats = [...new Set(data.units.map((u) => u.category))].sort((a, b) => catCount(b) - catCount(a));
  if (data.units.some((u) => u.pick)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vm-chip vm-chip--picks";
    b.dataset.cat = PICKS;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<i></i>Our picks`;
    catBar.append(b);
  }
  for (const c of cats) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vm-chip";
    b.style.setProperty("--c", CATEGORY_COLOURS[c] ?? FALLBACK);
    b.dataset.cat = c;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<i></i>${esc(c)}`;
    catBar.append(b);
  }
  // Arrows either side of the chip row, so the chips past the edge can be reached without a trackpad.
  const arrows = (["prev", "next"] as const).map((dir) => {
    const a = document.createElement("button");
    a.type = "button";
    a.className = `vm-cats-arrow vm-cats-arrow--${dir}`;
    a.setAttribute("aria-label", dir === "next" ? "More categories" : "Previous categories");
    a.innerHTML = dir === "next" ? "&#8250;" : "&#8249;";
    a.addEventListener("click", () => catBar.scrollBy({ left: (dir === "next" ? 1 : -1) * catBar.clientWidth * 0.7, behavior: "smooth" }));
    catBar.after(a);
    return a;
  });
  const syncArrows = () => {
    const max = catBar.scrollWidth - catBar.clientWidth;
    const atStart = catBar.scrollLeft <= 2, atEnd = catBar.scrollLeft >= max - 2;
    arrows[0].hidden = atStart;
    arrows[1].hidden = atEnd;
    catBar.classList.toggle("vm-cats--fade-l", !atStart);
    catBar.classList.toggle("vm-cats--fade-r", !atEnd);
  };
  catBar.addEventListener("scroll", syncArrows, { passive: true });
  new ResizeObserver(syncArrows).observe(catBar);
  syncArrows();
  catBar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-cat]");
    if (!b) return;
    const c = b.dataset.cat!;
    activeCats.has(c) ? activeCats.delete(c) : activeCats.add(c);
    b.setAttribute("aria-pressed", String(activeCats.has(c)));
    applyState();
  });

  // ---- amenity toggles ----
  const typesPresent = new Set((data.facilities ?? []).map((f) => f.type));
  for (const a of AMENITIES) {
    if (!a.types.some((t) => typesPresent.has(t))) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = `vm-fac vm-fac--${a.types[0]} vm-amenity`;
    b.innerHTML = ICONS[a.types[0]];
    b.title = a.label;
    b.setAttribute("aria-label", `Show ${a.label.toLowerCase()}`);
    b.setAttribute("aria-pressed", String(a.on));
    b.addEventListener("click", () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", String(on));
      a.types.forEach((t) => (on ? amenitiesOn.add(t) : amenitiesOn.delete(t)));
      applyState();
    });
    amenityBar.append(b);
  }

  // ---- search ----
  type Hit = { kind: "unit"; r: UnitRec } | { kind: "fac"; f: FacRec };
  let hits: Hit[] = [];
  let active = -1;
  function renderResults() {
    results.innerHTML = "";
    hits.forEach((h, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.id = `vm-opt-${data.slug}-${i}`;
      li.setAttribute("aria-selected", String(i === active));
      if (h.kind === "unit") {
        li.innerHTML = `<i style="--c:${h.r.base}"></i><span>${esc(h.r.unit.name)}<small>${esc(h.r.unit.category)}</small></span><em>${esc(shortLevel(levelById.get(h.r.unit.level)!))}</em>`;
      } else {
        li.innerHTML = `<span class="vm-fac vm-fac--${h.f.f.type} vm-fac--inline">${ICONS[h.f.f.type] ?? ""}</span><span>${esc(h.f.f.name)}<small>${esc(FACILITY_NAMES[h.f.f.type] ?? "")}</small></span><em>${esc(shortLevel(levelById.get(h.f.f.level)!))}</em>`;
      }
      li.addEventListener("mousedown", (e) => { e.preventDefault(); pick(i); });
      results.append(li);
    });
    if (!hits.length && search.value.trim().length >= 2) {
      const li = document.createElement("li");
      li.className = "vm-empty";
      li.textContent = "Nothing by that name here";
      results.append(li);
    }
    results.hidden = !results.children.length;
    search.setAttribute("aria-expanded", String(!results.hidden));
    if (active >= 0) search.setAttribute("aria-activedescendant", `vm-opt-${data.slug}-${active}`);
    else search.removeAttribute("aria-activedescendant");
  }
  function pick(i: number) {
    const h = hits[i];
    if (!h) return;
    search.value = h.kind === "unit" ? h.r.unit.name : h.f.f.name;
    hits = []; active = -1; renderResults();
    search.blur();
    if (h.kind === "unit") select(h.r, true); else selectFacility(h.f, true);
  }
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    hits = [];
    active = -1;
    if (q.length >= 2) {
      const starts = unitRecs.filter((r) => r.unit.name.toLowerCase().startsWith(q));
      const inside = unitRecs.filter((r) => !starts.includes(r) && r.unit.name.toLowerCase().includes(q));
      hits = [...starts, ...inside].slice(0, 7).map((r) => ({ kind: "unit" as const, r }));
      // "toilets", "lift", "cash": one per level, nearest to the middle of the view first.
      const facs = facRecs.filter((f) => `${f.f.name} ${FACILITY_NAMES[f.f.type] ?? ""}`.toLowerCase().includes(q));
      const seen = new Set<string>();
      for (const f of facs.sort((a, b) => a.centre.distanceTo(controls.target) - b.centre.distanceTo(controls.target))) {
        const key = `${f.f.type}|${f.f.level}`;
        if (seen.has(key) || hits.length >= 9) continue;
        seen.add(key);
        hits.push({ kind: "fac", f });
      }
      if (hits.length) active = 0;
    }
    renderResults();
    root.classList.toggle("has-query", !!search.value);
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && hits.length) { active = (active + 1) % hits.length; renderResults(); e.preventDefault(); }
    else if (e.key === "ArrowUp" && hits.length) { active = (active - 1 + hits.length) % hits.length; renderResults(); e.preventDefault(); }
    else if (e.key === "Enter") { pick(Math.max(0, active)); e.preventDefault(); }
    else if (e.key === "Escape") { search.value = ""; hits = []; renderResults(); root.classList.remove("has-query"); }
  });
  search.addEventListener("blur", () => setTimeout(() => { results.hidden = true; }, 120));
  search.addEventListener("focus", () => { if (hits.length) results.hidden = false; });
  $("[data-vm-clear]").addEventListener("click", () => {
    search.value = ""; hits = []; renderResults(); root.classList.remove("has-query"); search.focus();
  });

  // ---- directory ----
  let dirScope: "level" | "all" = "level";
  function renderDirectory() {
    const list = unitRecs
      .filter((r) => catMatch(r) && (dirScope === "all" || activeLevel === "all" || r.unit.level === activeLevel))
      .sort((a, b) => a.unit.name.localeCompare(b.unit.name, "en", { sensitivity: "base" }));
    dirCount.textContent = `${list.length} ${list.length === 1 ? "place" : "places"}`;
    dirList.innerHTML = "";
    let letter = "";
    const frag = document.createDocumentFragment();
    for (const r of list) {
      const first = r.unit.name.trim()[0]?.toUpperCase() ?? "#";
      const l = /[A-Z]/.test(first) ? first : "#";
      if (l !== letter) {
        letter = l;
        const h = document.createElement("li");
        h.className = "vm-dir__letter";
        h.textContent = l;
        frag.append(h);
      }
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<i style="--c:${r.base}"></i><span>${esc(r.unit.name)}<small>${esc(r.unit.category)}</small></span><em>${esc(shortLevel(levelById.get(r.unit.level)!))}</em>`;
      b.addEventListener("click", () => {
        if (stage.clientWidth < 720) closeDir();
        select(r, true);
      });
      li.append(b);
      frag.append(li);
    }
    dirList.append(frag);
  }
  const dirBtn = root.querySelector<HTMLButtonElement>("[data-action='directory']");
  function closeDir() { dir.hidden = true; dirBtn?.setAttribute("aria-pressed", "false"); }
  root.querySelectorAll<HTMLButtonElement>("[data-vm-scope]").forEach((b) =>
    b.addEventListener("click", () => {
      dirScope = b.dataset.vmScope as "level" | "all";
      root.querySelectorAll("[data-vm-scope]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderDirectory();
    }));

  // ---- toolbar ----
  const fsBtn = root.querySelector<HTMLButtonElement>("[data-action='fullscreen']");
  if (!document.fullscreenEnabled && fsBtn) fsBtn.hidden = true;
  root.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
    if (!b) return;
    const off = camera.position.clone().sub(controls.target);
    switch (b.dataset.action) {
      case "zoom-in": animateCamera(controls.target.clone().add(off.multiplyScalar(0.6)), controls.target.clone(), 400); break;
      case "zoom-out": animateCamera(controls.target.clone().add(off.multiplyScalar(1.6)), controls.target.clone(), 400); break;
      case "north": flyTo(controls.target.clone(), off.length(), 0, 600); break;
      case "dim": {
        mode3d = !mode3d;
        b.setAttribute("aria-pressed", String(!mode3d));
        b.querySelector("span")!.textContent = mode3d ? "2D" : "3D";
        b.setAttribute("aria-label", mode3d ? "Flat 2D view" : "3D view");
        if (mode3d) controls.maxPolarAngle = Math.PI * 0.44;
        flyTo(controls.target.clone(), off.length(), controls.getAzimuthalAngle(), 700);
        if (!mode3d && anim) anim.done = () => { controls.maxPolarAngle = 0.0001; };
        break;
      }
      case "reset":
        select(null); search.value = ""; root.classList.remove("has-query");
        setLevel(startLevel, false); home();
        break;
      case "fullscreen":
        if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen?.();
        break;
      case "directory":
        dir.hidden = !dir.hidden;
        b.setAttribute("aria-pressed", String(!dir.hidden));
        if (!dir.hidden) renderDirectory();
        break;
      case "dir-close": closeDir(); break;
      case "locate": locate(); break;
    }
  });
  document.addEventListener("fullscreenchange", () => root.classList.toggle("is-fullscreen", document.fullscreenElement === root));
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (selected || selectedFac) && document.activeElement !== search) select(null);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea")) {
      const r = root.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight) { e.preventDefault(); search.focus(); }
    }
  });

  // ---- you are here: GPS dot at street level (GPS cannot tell which mall level you are on) ----
  const meMat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false });
  const me = new THREE.Group();
  const meAcc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), meMat(0x1a73e8, 0.16));
  const meRing = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32), meMat(0xffffff, 1));
  const meDot = new THREE.Mesh(new THREE.CircleGeometry(3, 32), meMat(0x1a73e8, 1));
  [meAcc, meRing, meDot].forEach((m, i) => { m.rotation.x = -Math.PI / 2; m.position.y = i * 0.05; m.renderOrder = 50 + i; me.add(m); });
  me.visible = false;
  scene.add(me);
  let meWatch: number | null = null;
  let meFirst = true;
  const locBtn = root.querySelector<HTMLButtonElement>("[data-action='locate']");
  if (!("geolocation" in navigator) && locBtn) locBtn.hidden = true;
  function locate() {
    if (meWatch !== null) {
      // Second press re-centres; the watch keeps running.
      if (me.visible) flyTo(me.position.clone(), Math.min(fitDistance(), 320), controls.getAzimuthalAngle(), 700);
      return;
    }
    locBtn?.setAttribute("aria-pressed", "true");
    flash("Finding you…");
    meWatch = navigator.geolocation.watchPosition((p) => {
      const v = proj([p.coords.longitude, p.coords.latitude]);
      const far = Math.hypot(v.x - centre0.x, v.y - centre0.z);
      if (far > span * 0.9) {
        me.visible = false;
        if (meFirst) flash(`You are ${far >= 1000 ? (far / 1000).toFixed(1) + " km" : Math.round(far) + " m"} from this map`);
        meFirst = false;
        return;
      }
      me.position.set(v.x, me.position.y, v.y);
      meAcc.scale.setScalar(Math.max(6, Math.min(p.coords.accuracy, 250)));
      me.visible = true;
      labelsDirty = true;
      if (meFirst) {
        meFirst = false;
        if (streetLevel && activeLevel !== "all" && activeLevel !== streetLevel) setLevel(streetLevel, false);
        flyTo(me.position.clone(), Math.min(fitDistance(), 320), controls.getAzimuthalAngle(), 900);
      }
    }, (err) => {
      flash(err.code === err.PERMISSION_DENIED ? "Location is turned off for this site" : "Could not find your location");
      if (meWatch !== null) navigator.geolocation.clearWatch(meWatch);
      meWatch = null; meFirst = true;
      locBtn?.setAttribute("aria-pressed", "false");
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }

  const hintTimer = window.setTimeout(hideHint, 8000);
  function hideHint() { clearTimeout(hintTimer); hint.classList.add("is-gone"); }

  // ---- picking ----
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(ev: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const meshes = unitRecs.filter((u) => u.mesh.parent!.visible && catMatch(u)).map((u) => u.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? meshToRec.get(hit.object) ?? null : null;
  }
  let down = { x: 0, y: 0, t: 0 };
  renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || performance.now() - down.t > 500) return; // a drag
    select(pickAt(e), false);
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const h = pickAt(e);
    if (h !== hovered) {
      hovered = h;
      renderer.domElement.style.cursor = h ? "pointer" : "";
      labelsDirty = true;
    }
  });
  renderer.domElement.addEventListener("pointerleave", () => { if (hovered) { hovered = null; labelsDirty = true; } });

  // ---- sizing and loop ----
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    labelsDirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  applyState();
  for (const lg of levelGroups.values()) lg.group.position.y = lg.targetY;
  resize();
  {
    // Start wide and swoop in.
    const offset = new THREE.Vector3().setFromSphericalCoords(fitDistance() * 1.5, TILT, homeAz - 0.5);
    camera.position.copy(centre0).add(offset);
    controls.target.copy(centre0);
    controls.update();
    home(1400);
  }
  controls.addEventListener("change", () => (labelsDirty = true));

  // Deep link: ?shop=<slug>
  const want = new URL(location.href).searchParams.get("shop");
  const linked = want ? unitRecs.find((r) => r.slug === want) : undefined;
  if (linked) setTimeout(() => select(linked, true), 600);

  const bounds = box.clone().expandByScalar(span * 0.4);
  renderer.setAnimationLoop((now) => {
    if (anim) {
      const t = ease(Math.min(1, (now - anim.start) / anim.dur));
      camera.position.lerpVectors(anim.p0, anim.p1, t);
      controls.target.lerpVectors(anim.t0, anim.t1, t);
      labelsDirty = true;
      if (t >= 1) { const done = anim.done; anim = null; done?.(); }
    }
    // Keep the venue on screen: the target can't wander far off the map.
    const tg = controls.target;
    const cx = THREE.MathUtils.clamp(tg.x, bounds.min.x, bounds.max.x), cz = THREE.MathUtils.clamp(tg.z, bounds.min.z, bounds.max.z);
    if (cx !== tg.x || cz !== tg.z) { camera.position.x += cx - tg.x; camera.position.z += cz - tg.z; tg.x = cx; tg.z = cz; }
    controls.update();
    for (const lg of levelGroups.values()) {
      const dy = lg.targetY - lg.group.position.y;
      if (Math.abs(dy) > 0.01) { lg.group.position.y += dy * 0.16; labelsDirty = true; }
    }
    if (halo.visible) {
      const k = (now % 1600) / 1600;
      halo.scale.setScalar(haloRadius * (1 + 0.22 * Math.sin(k * Math.PI * 2)));
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.cos(k * Math.PI * 2);
    }
    if (me.visible) {
      // Ride the street level as it moves between the stacked and single-level views.
      const sl = levelGroups.get(streetLevel ?? (activeLevel !== "all" ? activeLevel : stacked[0]?.id ?? ""));
      me.position.y = (sl?.group.visible ? sl.group.position.y : 0) + 1.5;
      const k = (now % 2000) / 2000;
      meRing.scale.setScalar(1 + 0.12 * Math.sin(k * Math.PI * 2));
    }
    for (const sp of spins) sp.g.rotation.z = -((now / 1000) / sp.period) * Math.PI * 2;
    needle.style.transform = `rotate(${controls.getAzimuthalAngle()}rad)`;
    turnPointers(controls.getAzimuthalAngle());
    if (labelsDirty) updateLabels();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  });
  root.classList.add("is-ready");
}

document.querySelectorAll<HTMLElement>("[data-venue-map]").forEach(mountVenueMap);
