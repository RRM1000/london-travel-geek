// The maps inside guides: restaurants, hotels, walking routes and everything in an area.
// ArticleLayout loads this only on a page that has one of them.
import { restaurantMaps } from "../data/restaurantMaps";
import { routeMaps } from "../data/routeMaps";
import { hotelMaps, hotelCategoryLabels } from "../data/hotelMaps";
import { guideMap, whenOpened, type Point } from "./map-lib";

type Pin = {
  at: Point; name: string; tone: string; group?: string;
  /** A walk's stop number; `alt` is one you choose between, drawn hollow. */
  number?: string; alt?: boolean;
  label?: string; details?: string; note?: string;
  links: { text: string; href: string; out?: boolean }[];
};

const el = (tag: string, cls = "", text = "") => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const search = (q: string) => ({ text: "Google Maps", href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, out: true });
const join = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" · ");

function card(p: Pin) {
  const c = el("div", "gm-card");
  if (p.label) {
    const tag = el("span", "gm-card__label");
    tag.append(el("i", p.tone), p.label);
    c.append(tag);
  }
  c.append(el("strong", "", p.number ? `${p.number}. ${p.name}` : p.name));
  if (p.details) c.append(el("span", "gm-card__details", p.details));
  if (p.note) c.append(el("p", "", p.note));
  const row = el("div", "gm-card__links");
  for (const l of p.links) {
    const a = el("a", "", l.text) as HTMLAnchorElement;
    a.href = l.href;
    if (l.out) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
    row.append(a);
  }
  c.append(row);
  return c;
}

async function draw(element: HTMLElement, pins: Pin[], opts: { maxZoom: number; line?: Point[]; sorry: string }) {
  if (element.dataset.mapReady === "true" || !pins.length) return;
  element.dataset.mapReady = "true";
  try {
    const { gl, map } = await guideMap(element, pins.map((p) => p.at), opts);
    if (opts.line && opts.line.length > 1) {
      map.addSource("route", { type: "geojson", tolerance: 0, data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: opts.line } } });
      const layout = { "line-cap": "round", "line-join": "round" };
      map.addLayer({ id: "route-edge", type: "line", source: "route", layout, paint: { "line-color": "#fff", "line-width": 8, "line-opacity": 0.9 } });
      map.addLayer({ id: "route", type: "line", source: "route", layout, paint: { "line-color": "#d6392f", "line-width": 4, "line-dasharray": [0.2, 1.8] } });
    }
    const small = pins.length > 24;
    const markers = pins.map((p) => {
      const pin = el("div", `gm-pin ${p.tone}${p.number ? " gm-pin--stop" : small ? " gm-pin--dot" : ""}${p.alt ? " gm-pin--alt" : ""}`);
      pin.setAttribute("role", "button");
      pin.setAttribute("aria-label", p.number ? `Stop ${p.number}, ${p.name}` : p.name);
      pin.title = p.name;
      pin.append(el("span", "", p.number ?? ""));
      const popup = new gl.Popup({ className: "gm-popup", maxWidth: "17.5rem", offset: p.number ? 18 : small ? 12 : [0, -34], closeButton: true, focusAfterOpen: false }).setDOMContent(card(p));
      popup.on("open", () => pin.classList.add("is-open"));
      popup.on("close", () => pin.classList.remove("is-open"));
      const marker = new gl.Marker({ element: pin, anchor: p.number || small ? "center" : "bottom" }).setLngLat(p.at).setPopup(popup).addTo(map);
      return { marker, popup, pin, group: p.group };
    });

    // An area map's key doubles as switches: tap "Stay" to hide the hotels.
    element.closest("details")?.querySelectorAll<HTMLButtonElement>("[data-map-group]").forEach((b) => {
      b.disabled = false;
      b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", String(on));
        for (const m of markers) if (m.group === b.dataset.mapGroup) {
          m.pin.hidden = !on;
          if (!on) m.popup.remove();
        }
      });
    });
  } catch (e) {
    console.warn(e);
    element.classList.remove("guide-map");
    element.replaceChildren(el("p", "", `The map could not load. ${opts.sorry}`));
    delete element.dataset.mapReady;
  }
}

const each = (selector: string, run: (element: HTMLElement) => void) =>
  document.querySelectorAll<HTMLElement>(selector).forEach((e) => whenOpened(e, () => run(e)));

const RESTAURANT_LABEL: Record<string, string> = { video: "From a video", streetfood: "Street food" };
each("[data-restaurant-map]", (e) => void draw(e, (restaurantMaps[e.dataset.restaurantMap ?? ""] ?? []).map((m) => ({
  at: [m.longitude, m.latitude], name: m.name, tone: `restaurant-map-marker--${m.type}`, label: RESTAURANT_LABEL[m.type],
  details: join(m.area, m.price, m.station && `near ${m.station}`),
  links: [
    ...(m.articleAnchor ? [{ text: "Read about it", href: m.articleAnchor }] : []),
    ...(m.videoUrl ? [{ text: "Watch this visit", href: m.videoUrl }] : []),
    search(`${m.name}, ${m.area}, London`),
  ],
})), { maxZoom: 14, sorry: "Each place is listed with its area and nearest station in the guide below." }));

each("[data-hotel-map]", (e) => void draw(e, (hotelMaps[e.dataset.hotelMap ?? ""] ?? []).map((m) => ({
  at: [m.longitude, m.latitude], name: m.name, tone: `hotel-map-marker--${m.category}`, label: hotelCategoryLabels[m.category],
  details: m.area, note: m.note,
  links: [...(m.articleAnchor ? [{ text: "Read about it", href: m.articleAnchor }] : []), search(`${m.name}, ${m.area}, London`)],
})), { maxZoom: 14, sorry: "Each one is listed by area in the guide below." }));

each("[data-route-map]", (e) => {
  const stops = routeMaps[e.dataset.routeMap ?? ""] ?? [];
  void draw(e, stops.map((s) => ({
    at: [s.longitude, s.latitude], name: s.name, tone: "route-map-marker--stop", number: s.stop, alt: !s.onRoute, note: s.note,
    links: [
      ...(s.articleAnchor ? [{ text: "Read about this stop", href: s.articleAnchor }] : []),
      { text: "Walk here", href: `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${s.latitude},${s.longitude}`, out: true },
    ],
  })), {
    maxZoom: 16.5, line: stops.filter((s) => s.onRoute).map((s) => [s.longitude, s.latitude]),
    sorry: "The stops are numbered in walking order in the guide below, each with its nearest station.",
  });
});

type AreaRow = { name: string; lat: number; lng: number; type: string; label: string; station?: string };
each("[data-area-map]", (e) => {
  let rows: AreaRow[] = [];
  try { rows = JSON.parse(e.closest("section")?.querySelector("[data-area-map-data]")?.textContent ?? "[]"); } catch { /* none */ }
  void draw(e, rows.map((m) => ({
    at: [m.lng, m.lat], name: m.name, tone: `area-map-marker--${m.type}`, group: m.type, label: m.label, details: m.station,
    links: [search(`${m.name}, London`)],
  })), { maxZoom: 15.5, sorry: "Every place on it is listed in the sections of this guide." });
});
