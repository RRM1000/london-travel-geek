// 3D venue map: a shopping centre or market, level by level, with every unit
// we can place from a source. Data comes from data/3d-maps/<slug>.json (see
// data/3d-maps/SCHEMA.md), embedded in the page as JSON.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";

type LonLat = [number, number];
interface Level { id: string; name: string; order: number }
interface Outline { level: string; kind: "building" | "mall" | "open" | "water"; polygon: LonLat[]; holes?: LonLat[][] }
interface Unit {
  name: string; category: string; level: string; unit?: string;
  polygon?: LonLat[]; point?: LonLat; url?: string;
}
interface Facility { type: string; name: string; level: string; point: LonLat }
interface VenueData {
  slug: string; name: string; levels: Level[]; outlines: Outline[];
  units: Unit[]; facilities?: Facility[];
}

export const CATEGORY_COLOURS: Record<string, string> = {
  "Fashion": "#d6392f",
  "Shoes & Accessories": "#e07a2f",
  "Beauty & Health": "#d4569b",
  "Electronics": "#3a6fd8",
  "Home": "#8a6b3f",
  "Department Store": "#6b3fa0",
  "Sports": "#2f9e5b",
  "Kids & Toys": "#f2b632",
  "Food & Drink": "#e8582b",
  "Groceries": "#6fae3a",
  "Entertainment": "#1d8f9e",
  "Services": "#7a8794",
  "Jewellery": "#c9a227",
  "Gifts & Books": "#9e5a2f",
  "Market Stall": "#b8476f",
};
const FALLBACK = "#7a8794";
const LEVEL_GAP = 9; // metres between stacked levels in the exploded view
const UNIT_HEIGHT = 3.2;
const STALL_RADIUS = 1.6; // a unit known only by its point is drawn as a round stall
const STALL_HEIGHT = 2.4;
const AUTO_LABEL_DIST = 150; // metres: shop names appear once the camera is this close

const FACILITY_LABEL: Record<string, string> = {
  toilets: "WC", entrance: "Entrance", station: "Station", "car-park": "P",
  lift: "⇅", escalator: "↗", info: "i", "baby-change": "Baby", atm: "£",
};

export function mountVenueMap(root: HTMLElement) {
  const data: VenueData = JSON.parse(root.querySelector("script[type='application/json']")!.textContent!);
  const stage = root.querySelector<HTMLElement>("[data-vm-stage]")!;
  const levelBar = root.querySelector<HTMLElement>("[data-vm-levels]")!;
  const catBar = root.querySelector<HTMLElement>("[data-vm-cats]")!;
  const search = root.querySelector<HTMLInputElement>("[data-vm-search]")!;
  const results = root.querySelector<HTMLElement>("[data-vm-results]")!;
  const info = root.querySelector<HTMLElement>("[data-vm-info]")!;

  // ---- projection: lon/lat to local metres around the venue's centre ----
  const all: LonLat[] = [];
  data.outlines.forEach((o) => all.push(...o.polygon));
  data.units.forEach((u) => (u.polygon ? all.push(...u.polygon) : u.point && all.push(u.point)));
  const lon0 = all.reduce((s, p) => s + p[0], 0) / all.length;
  const lat0 = all.reduce((s, p) => s + p[1], 0) / all.length;
  const mLat = 111320, mLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  // x east, z south (three.js y is up)
  const proj = ([lon, lat]: LonLat) => new THREE.Vector2((lon - lon0) * mLon, -(lat - lat0) * mLat);

  const levels = [...data.levels].sort((a, b) => a.order - b.order);
  // Car-park decks stay out of the stacked "All levels" view; each still has its own button.
  const isCarPark = (l: Level) => /car ?park/i.test(l.name);
  const stacked = levels.filter((l) => !isCarPark(l));
  const levelIndex = new Map(stacked.map((l, i) => [l.id, i]));
  const elevOf = (id: string) => (levelIndex.get(id) ?? 0) * LEVEL_GAP;

  // ---- renderer ----
  const css = getComputedStyle(document.documentElement);
  const bg = css.getPropertyValue("--bg").trim() || "#faf7f2";
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = "vm__labels";
  stage.appendChild(labels.domElement);

  const camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.screenSpacePanning = false;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-200, 400, 150);
  scene.add(sun);

  // ---- geometry helpers ----
  // Drawn in x / -z so that after rotating -90deg about x it lands on x / z.
  function ring(poly: LonLat[]) {
    const pts = poly.map(proj);
    if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.01) pts.pop();
    return pts.map((p) => new THREE.Vector2(p.x, -p.y));
  }
  function shapeOf(poly: LonLat[], holes: LonLat[][] = []) {
    const shape = new THREE.Shape(ring(poly));
    for (const h of holes) if (h.length >= 3) shape.holes.push(new THREE.Path(ring(h)));
    return shape;
  }
  function slab(poly: LonLat[], depth: number, holes: LonLat[][] = []) {
    const g = new THREE.ExtrudeGeometry(shapeOf(poly, holes), { depth, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }

  const OUTLINE_STYLE: Record<Outline["kind"], { colour: string; depth: number; y: number; opacity: number }> = {
    building: { colour: "#cbc1ad", depth: 0.4, y: -0.4, opacity: 1 },
    mall: { colour: "#ece6da", depth: 0.42, y: -0.38, opacity: 1 },
    open: { colour: "#cfc8b8", depth: 0.3, y: -0.4, opacity: 1 },
    water: { colour: "#6fa8c9", depth: 0.2, y: -0.6, opacity: 0.9 },
  };

  interface LevelGroup { group: THREE.Group; floor: THREE.Mesh[] }
  const levelGroups = new Map<string, LevelGroup>();
  for (const l of levels) {
    const group = new THREE.Group();
    group.position.y = elevOf(l.id);
    scene.add(group);
    levelGroups.set(l.id, { group, floor: [] });
  }

  for (const o of data.outlines) {
    const lg = levelGroups.get(o.level);
    if (!lg || o.polygon.length < 3) continue;
    const s = OUTLINE_STYLE[o.kind] ?? OUTLINE_STYLE.building;
    const mesh = new THREE.Mesh(
      slab(o.polygon, s.depth, o.holes),
      new THREE.MeshLambertMaterial({ color: s.colour, transparent: s.opacity < 1, opacity: s.opacity }),
    );
    mesh.position.y = s.y;
    lg.group.add(mesh);
    lg.floor.push(mesh);
    if (o.kind === "building") {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(slab(o.polygon, 0.4)),
        new THREE.LineBasicMaterial({ color: "#857c6c" }),
      );
      edges.position.y = -0.4;
      lg.group.add(edges);
    }
  }

  interface UnitRec { unit: Unit; mesh: THREE.Mesh; colour: THREE.Color; label: CSS2DObject; centre: THREE.Vector3; height: number; area: number }
  const unitRecs: UnitRec[] = [];
  const meshToRec = new Map<THREE.Object3D, UnitRec>();

  for (const u of data.units) {
    const lg = levelGroups.get(u.level);
    if (!lg) continue;
    let geo: THREE.BufferGeometry;
    let centre: THREE.Vector2;
    let height = UNIT_HEIGHT, area = 8;
    if (u.polygon && u.polygon.length >= 3) {
      geo = slab(u.polygon, UNIT_HEIGHT);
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
    } else if (u.point) {
      centre = proj(u.point);
      height = STALL_HEIGHT;
      geo = new THREE.CylinderGeometry(STALL_RADIUS, STALL_RADIUS, STALL_HEIGHT, 14);
      geo.translate(centre.x, STALL_HEIGHT / 2, centre.y);
    } else continue;
    const colour = new THREE.Color(CATEGORY_COLOURS[u.category] ?? FALLBACK);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: colour.clone(), transparent: true, opacity: 0.92 }));
    lg.group.add(mesh);

    const el = document.createElement("div");
    el.className = "vm__label";
    el.textContent = u.name;
    const label = new CSS2DObject(el);
    label.position.set(centre.x, height + 1.2, centre.y);
    label.visible = false;
    lg.group.add(label);

    const rec: UnitRec = { unit: u, mesh, colour, label, centre: new THREE.Vector3(centre.x, 0, centre.y), height, area };
    unitRecs.push(rec);
    meshToRec.set(mesh, rec);
  }

  // Lifts, escalators, cash machines and baby rooms only show on a single level, or they swamp the view.
  const MINOR = new Set(["lift", "escalator", "atm", "baby-change"]);
  const facilityObjs: { f: Facility; obj: CSS2DObject }[] = [];
  for (const f of data.facilities ?? []) {
    const lg = levelGroups.get(f.level);
    if (!lg) continue;
    const c = proj(f.point);
    const el = document.createElement("div");
    el.className = `vm__facility vm__facility--${f.type}`;
    el.textContent = FACILITY_LABEL[f.type] ?? f.type;
    el.title = f.name;
    const obj = new CSS2DObject(el);
    obj.position.set(c.x, 1.5, c.y);
    lg.group.add(obj);
    facilityObjs.push({ f, obj });
  }

  // ---- camera framing ----
  // Frame the shop levels only; car-park decks can sprawl well beyond them.
  const box = new THREE.Box3();
  // Frame on the shops themselves: OSM outlines can run well past the venue.
  for (const r of unitRecs) if (stacked.some((l) => l.id === r.unit.level)) box.expandByObject(r.mesh);
  const size = box.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.z, 60);
  function frame(target: THREE.Vector3, dist: number) {
    controls.target.copy(target);
    camera.position.set(target.x - dist * 0.35, target.y + dist * 0.75, target.z + dist * 0.65);
    controls.update();
  }
  // Fit the whole venue: a narrow (phone) stage needs the camera further back.
  const home = () => {
    const fit = span / (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.min(camera.aspect, 1);
    const y = activeLevel === "all" ? size.y / 3 : 0;
    frame(box.getCenter(new THREE.Vector3()).setY(y), fit * (activeLevel === "all" ? 0.6 : 0.58) * (camera.aspect < 1 ? 1.35 : 1));
  };

  // ---- state: level, categories, selection ----
  // Open on the level with the most units; the stacked view hides lower floors under upper ones.
  const unitCount = (id: string) => data.units.filter((u) => u.level === id).length;
  const mainLevel = stacked.length > 1 ? [...stacked].sort((a, b) => unitCount(b.id) - unitCount(a.id))[0].id : "all";
  let activeLevel: string | "all" = mainLevel;
  const activeCats = new Set<string>();
  let selected: UnitRec | null = null;
  let hovered: UnitRec | null = null;

  function matches(r: UnitRec) {
    return (activeLevel === "all" ? r.mesh.parent!.visible : r.unit.level === activeLevel) && (!activeCats.size || activeCats.has(r.unit.category));
  }
  function applyState() {
    for (const l of levels) {
      const lg = levelGroups.get(l.id)!;
      const on = activeLevel === "all" ? !isCarPark(l) : activeLevel === l.id;
      // A single level drops to the ground and the others hide.
      lg.group.visible = on;
      lg.group.position.y = activeLevel === "all" ? elevOf(l.id) : 0;
    }
    // CSS2D labels ignore a hidden parent, so set each one directly.
    for (const { f, obj } of facilityObjs) {
      obj.visible = levelGroups.get(f.level)!.group.visible && (activeLevel !== "all" || !MINOR.has(f.type));
    }
    for (const r of unitRecs) {
      const m = r.mesh.material as THREE.MeshLambertMaterial;
      const on = matches(r);
      m.color.copy(on ? r.colour : new THREE.Color("#c9c4ba"));
      m.opacity = on ? 0.92 : 0.35;
      // The selected shop rises so it stands out from its neighbours.
      r.mesh.scale.y = r === selected ? 2 : 1;
      r.label.position.y = r.height * r.mesh.scale.y + 1.2;
      (r.label.element as HTMLElement).classList.toggle("is-selected", r === selected);
    }
    labelsDirty = true;
  }

  // Shop names: the selected and hovered shop always, others once the camera is
  // close enough, biggest units first, skipping any name that would overlap one
  // already shown.
  let labelsDirty = true;
  const byArea = () => [...unitRecs].sort((a, b) => b.area - a.area);
  let ordered = byArea();
  const tmp = new THREE.Vector3();
  function updateLabels() {
    labelsDirty = false;
    const w = stage.clientWidth, h = stage.clientHeight;
    const taken: [number, number, number, number][] = [];
    const queue = [selected, hovered, ...ordered].filter((r, i, a): r is UnitRec => !!r && a.indexOf(r) === i);
    for (const r of queue) {
      const forced = r === selected || r === hovered;
      const shown = r.mesh.parent!.visible && (forced || matches(r));
      let show = false;
      if (shown) {
        r.label.getWorldPosition(tmp);
        // Single level: every name that fits. Stacked view: only close up, or the floors read as noise.
        const near = activeLevel !== "all" || camera.position.distanceTo(tmp) < AUTO_LABEL_DIST;
        if (forced || near) {
          tmp.project(camera);
          if (tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05) {
            const x = ((tmp.x + 1) / 2) * w, y = ((1 - tmp.y) / 2) * h;
            const half = Math.min(r.unit.name.length, 24) * 3.4 + 8;
            const box: [number, number, number, number] = [x - half, y - 11, x + half, y + 11];
            const clash = taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
            if (forced || !clash) { show = true; taken.push(box); }
          }
        }
      }
      r.label.visible = show;
      (r.label.element as HTMLElement).classList.toggle("vm__label--auto", show && !forced);
    }
  }

  function select(r: UnitRec | null, fly = false) {
    selected = r;
    if (r) {
      const onShown = activeLevel === r.unit.level || (activeLevel === "all" && !isCarPark(levels.find((l) => l.id === r.unit.level)!));
      // A searched-for shop gets its level on its own: in the stacked view the floors above hide it.
      if (!onShown || fly) setLevel(r.unit.level);
      const lvl = levels.find((l) => l.id === r.unit.level);
      info.hidden = false;
      info.innerHTML = "";
      const h = document.createElement("strong");
      h.textContent = r.unit.name;
      const p = document.createElement("span");
      p.textContent = [r.unit.category, lvl?.name, r.unit.unit && `Unit ${r.unit.unit}`].filter(Boolean).join(" · ");
      info.append(h, p);
      if (r.unit.url) {
        const a = document.createElement("a");
        a.href = r.unit.url;
        a.rel = "noopener";
        a.target = "_blank";
        a.textContent = "Shop page";
        info.append(a);
      }
      if (fly) {
        const y = r.mesh.parent!.position.y;
        frame(r.centre.clone().setY(y), 70);
      }
    } else info.hidden = true;
    applyState();
  }

  function setLevel(id: string | "all") {
    activeLevel = id;
    levelBar.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === id)));
    applyState();
  }

  // ---- controls UI ----
  const mkBtn = (label: string, pressed: boolean) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vm__chip";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(pressed));
    return b;
  };
  if (levels.length > 1) {
    const allBtn = mkBtn("All levels", activeLevel === "all");
    allBtn.dataset.level = "all";
    levelBar.append(allBtn);
  }
  // Shop levels top floor first, then the car-park decks.
  for (const l of [...stacked].reverse()) {
    const b = mkBtn(l.name, levels.length === 1 || l.id === activeLevel);
    b.dataset.level = l.id;
    levelBar.append(b);
  }
  // Car-park decks sit behind one "Car parks" chip, or they fill the bar on a phone.
  const decks = levels.filter(isCarPark);
  if (decks.length) {
    const toggle = mkBtn("Car parks", false);
    toggle.classList.add("vm__chip--quiet");
    levelBar.append(toggle);
    const deckBtns = decks.map((l) => {
      const b = mkBtn(l.name.replace(/^car park/i, "").trim() || l.name, false);
      b.dataset.level = l.id;
      b.hidden = true;
      levelBar.append(b);
      return b;
    });
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-pressed") !== "true";
      toggle.setAttribute("aria-pressed", String(open));
      deckBtns.forEach((b) => (b.hidden = !open));
    });
  }
  levelBar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("button");
    if (b?.dataset.level) { setLevel(b.dataset.level); home(); }
  });

  const cats = [...new Set(data.units.map((u) => u.category))].sort();
  for (const c of cats) {
    const b = mkBtn(c, false);
    b.style.setProperty("--chip", CATEGORY_COLOURS[c] ?? FALLBACK);
    b.dataset.cat = c;
    catBar.append(b);
  }
  catBar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b?.dataset.cat) return;
    const c = b.dataset.cat;
    activeCats.has(c) ? activeCats.delete(c) : activeCats.add(c);
    b.setAttribute("aria-pressed", String(activeCats.has(c)));
    applyState();
  });

  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    results.innerHTML = "";
    if (q.length < 2) return;
    const hits = unitRecs.filter((r) => r.unit.name.toLowerCase().includes(q)).slice(0, 8);
    for (const r of hits) {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      const lvl = levels.find((l) => l.id === r.unit.level)?.name ?? "";
      b.textContent = `${r.unit.name} — ${lvl}`;
      b.addEventListener("click", () => {
        results.innerHTML = "";
        search.value = r.unit.name;
        select(r, true);
      });
      li.append(b);
      results.append(li);
    }
    if (!hits.length) {
      const li = document.createElement("li");
      li.textContent = "No shop by that name";
      results.append(li);
    }
  });
  root.querySelector("[data-vm-home]")?.addEventListener("click", () => { select(null); setLevel(mainLevel); home(); });

  // ---- picking ----
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(ev: PointerEvent) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const meshes = unitRecs.filter((u) => u.mesh.parent!.visible).map((u) => u.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    return hit ? meshToRec.get(hit.object) ?? null : null;
  }
  let down = { x: 0, y: 0 };
  renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // a drag, not a click
    select(pick(e));
  });
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const h = pick(e);
    if (h !== hovered) { hovered = h; renderer.domElement.style.cursor = h ? "pointer" : ""; applyState(); }
  });

  // ---- sizing and loop ----
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    labelsDirty = true;
  }
  new ResizeObserver(resize).observe(stage);
  applyState();
  resize();
  home();
  controls.addEventListener("change", () => (labelsDirty = true));
  renderer.setAnimationLoop(() => {
    controls.update();
    if (labelsDirty) updateLabels();
    renderer.render(scene, camera);
    labels.render(scene, camera);
  });
}

document.querySelectorAll<HTMLElement>("[data-venue-map]").forEach(mountVenueMap);
