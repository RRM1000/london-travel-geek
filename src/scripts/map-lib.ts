// The one way every map on the site is made: MapLibre GL over public/map-style.json, the site's own colours on
// a free OpenFreeMap basemap. Loaded only when a map is wanted.
const LIB = "https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl";
let lib: Promise<any> | null = null;
export function loadMapLibre(): Promise<any> {
  const w = window as any;
  if (w.maplibregl) return Promise.resolve(w.maplibregl);
  return (lib ??= new Promise((ok, no) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = `${LIB}.css`;
    document.head.append(css);
    const s = document.createElement("script");
    s.src = `${LIB}.js`;
    s.onload = () => ok(w.maplibregl);
    s.onerror = (e) => { lib = null; no(e); };
    document.head.append(s);
  }));
}

export type Point = [lng: number, lat: number];

/** A map inside an article, framed on its points. It leaves the page's own scrolling alone. */
export async function guideMap(element: HTMLElement, points: Point[], opts: { maxZoom?: number } = {}) {
  const gl = await loadMapLibre();
  const bounds = new gl.LngLatBounds();
  points.forEach((p) => bounds.extend(p));
  element.replaceChildren();
  element.classList.add("guide-map");
  const map = new gl.Map({
    container: element, style: "/map-style.json", bounds,
    fitBoundsOptions: { padding: { top: 64, bottom: 44, left: 40, right: 52 }, maxZoom: opts.maxZoom ?? 15 },
    minZoom: 4, maxZoom: 19, attributionControl: false, pitchWithRotate: false, dragRotate: false,
    cooperativeGestures: true,
    locale: {
      "CooperativeGesturesHandler.WindowsHelpText": "Hold Ctrl and scroll to zoom the map",
      "CooperativeGesturesHandler.MacHelpText": "Hold ⌘ and scroll to zoom the map",
      "CooperativeGesturesHandler.MobileHelpText": "Use two fingers to move the map",
    },
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.AttributionControl({ compact: element.clientWidth < 640 }), "bottom-right");
  map.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
  if (document.fullscreenEnabled) map.addControl(new gl.FullscreenControl({ container: element }), "top-right");
  // Full screen has no page to scroll, so one finger and the wheel work as on any map.
  document.addEventListener("fullscreenchange", () => {
    const full = document.fullscreenElement === element;
    map.cooperativeGestures[full ? "disable" : "enable"]();
  });
  await new Promise<void>((ok, no) => {
    map.once("load", () => ok());
    setTimeout(() => no(new Error("map took too long")), 25_000);
  });
  // The credit folds to its button on a small map; MapLibre starts it open.
  element.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact")?.classList.remove("maplibregl-compact-show");
  if (import.meta.env.DEV) (element as any).__map = map;
  return { gl, map };
}

/** The first time a map's section is opened, or at once if it already is. */
export function whenOpened(element: HTMLElement, run: () => void) {
  const shell = element.closest<HTMLDetailsElement>("details");
  if (!shell || shell.open) return run();
  shell.addEventListener("toggle", () => shell.open && run(), { once: true });
}
