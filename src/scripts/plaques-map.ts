// The London plaques map. MapLibre GL draws a free OpenFreeMap basemap in the
// site's colours (public/map-style.json); the plaques are one clustered GeoJSON
// source, so 3,600 of them cost no DOM. The side list, the cards and the walk
// all read the same filtered array.

type Plaque = {
  id: number; title: string; inscription: string; lat: number; lng: number;
  colour: string; org: string; erected: string; address: string; subject: string; category: string;
  born?: string; died?: string; role?: string; wiki?: string; photo?: string; portrait?: string;
  // Worked out once, on load
  name: string; line: string; hay: string;
};
type Photo = { src: string; by: string; lic: string };

const LONDON: [number, number] = [-0.1276, 51.5072];
const HEX: Record<string, string> = {
  blue: "#1f5fa8", green: "#2b7a52", brown: "#80532f", black: "#262b38", grey: "#6f7a88", red: "#c0312b",
  white: "#f7f5f0", bronze: "#a26c33", gold: "#c2932a", terracotta: "#bd5a2a", unknown: "#5a6a7d",
  maroon: "#7b241c", pink: "#cf86aa", brass: "#a68a3c", stone: "#b9ae9b", slate: "#51606b",
  "brushed metal": "#97a2ab", "film cell": "#262b38", marble: "#dad5ca", yellow: "#d3a92b", claret: "#6e1423",
  purple: "#6b46c1", orange: "#dd6b20", clear: "#dfe6ec", wood: "#7c5a3a", "red and black": "#c0312b",
  multicoloured: "#d6392f", "green and red": "#2b7a52", "belgian blue stone": "#51606b",
};
const PALE = new Set(["white", "marble", "clear", "stone"]);
const hex = (c: string) => HEX[c] ?? HEX.unknown;
const SUBJECTS: Record<string, string> = {
  music: "Music", "film-tv-theatre": "Film, TV & theatre", literature: "Literature", "art-design": "Art & design",
  "science-medicine": "Science & medicine", "politics-military": "Politics & military", sport: "Sport",
  royalty: "Royalty", other: "Everything else",
};
// Centre and radius for each area guide: roughly the neighbourhood, not a surveyed boundary.
const AREAS: Record<string, [string, number, number, number]> = {
  battersea: ["Battersea", 51.472, -0.1649, 1.3], belgravia: ["Belgravia", 51.4975, -0.1535, 0.7],
  bermondsey: ["Bermondsey", 51.4979, -0.0827, 1.1], bloomsbury: ["Bloomsbury", 51.522, -0.1257, 0.9],
  camden: ["Camden", 51.539, -0.1426, 1.1], "canary-wharf": ["Canary Wharf", 51.5054, -0.0235, 1.2],
  chelsea: ["Chelsea", 51.4875, -0.1687, 1.1], "city-of-london": ["the City of London", 51.5155, -0.0922, 1.2],
  "covent-garden": ["Covent Garden", 51.5117, -0.124, 0.7], fitzrovia: ["Fitzrovia", 51.5185, -0.1395, 0.7],
  greenwich: ["Greenwich", 51.4826, -0.0077, 1.3], hackney: ["Hackney", 51.545, -0.0553, 1.3],
  hampstead: ["Hampstead", 51.556, -0.178, 1.2], islington: ["Islington", 51.5416, -0.1022, 1.1],
  kensington: ["Kensington", 51.501, -0.1935, 1.1], "kings-cross": ["King's Cross", 51.5308, -0.1238, 0.9],
  marylebone: ["Marylebone", 51.5183, -0.15, 0.9], mayfair: ["Mayfair", 51.51, -0.149, 0.8],
  "notting-hill": ["Notting Hill", 51.515, -0.1964, 1], paddington: ["Paddington", 51.5154, -0.1755, 0.9],
  peckham: ["Peckham", 51.473, -0.0693, 1.2], richmond: ["Richmond", 51.4613, -0.3037, 1.4],
  shoreditch: ["Shoreditch", 51.5259, -0.0784, 1], soho: ["Soho", 51.5136, -0.1355, 0.7],
  "south-bank": ["the South Bank", 51.5062, -0.1104, 1], "south-kensington": ["South Kensington", 51.4941, -0.1738, 0.9],
  stratford: ["Stratford", 51.5416, -0.0042, 1.3], wapping: ["Wapping", 51.5044, -0.0552, 1],
  westminster: ["Westminster", 51.4995, -0.1357, 1.1],
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const shell = $("pm"), mapEl = $("pm-map"), sheet = $("pm-sheet"), listEl = $("pm-list"), countEl = $("pm-count");
const searchEl = $<HTMLInputElement>("pm-search"), suggestEl = $("pm-suggest"), sortEl = $<HTMLSelectElement>("pm-sort");
const filterBtn = $("pm-filter-btn"), filterPanel = $("pm-filters"), walkEl = $("pm-walk"), moreBtn = $("pm-more");
const starBtn = $("pm-star"), resetBtn = $("pm-reset"), areaBtn = $("pm-area"), msgEl = $("pm-msg");
const featured: Record<string, string> = JSON.parse($("pm-featured").textContent || "{}");
const isStar = (p: Plaque) => String(p.id) in featured;

const esc = (s: string) => s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]!);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (n: number) => n.toLocaleString("en-GB");
const small = () => matchMedia("(max-width: 52rem)").matches;

let plaques: Plaque[] = [], shown: Plaque[] = [];
let byId = new Map<number, Plaque>();
let media: Record<string, Photo> = {};
let map: any = null, gl: any = null, popup: any = null;
let query = "", starOnly = false, area = "", openId = 0;
let here: [number, number] | null = null;
const colours = new Set<string>(), subjects = new Set<string>();
let listLimit = 40;

// ------------------------------------------------------------------- wording
const COLOUR_WORD = new RegExp(`(\\s+(${[...Object.keys(HEX), "metal", "gray"].join("|")}))?\\s+plaque$`, "i");
function prepare(p: Plaque): Plaque {
  p.inscription = p.inscription.replace(/\s+/g, " ").trim();
  const bare = p.title.replace(/\s+/g, " ").trim()
    .replace(COLOUR_WORD, "");
  p.name = bare && !/№/.test(p.title) && !(bare.toLowerCase() in HEX) ? bare : p.subject || clip(p.inscription, 58);
  // Dates and role belong to the lead name, so a plaque to two people prints neither.
  const one = p.subject && !/ and |, | & /.test(p.name);
  const dates = p.born && p.died ? `${p.born}–${p.died}` : p.born ? `born ${p.born}` : p.died ? `died ${p.died}` : "";
  // "King Henry VIII's Manor House" is really about Hans Sloane, so say whose dates they are.
  const named = one && p.name.toLowerCase().includes(p.subject.split(" ").at(-1)!.toLowerCase());
  p.line = one ? [!named && p.subject, p.role && cap(p.role), dates].filter(Boolean).join(" · ") : "";
  p.hay = `${p.name} ${p.subject} ${p.inscription} ${p.org} ${p.address} ${p.role ?? ""}`.toLowerCase();
  return p;
}
function clip(s: string, n: number) {
  if (s.length <= n) return s;
  return s.slice(0, s.lastIndexOf(" ", n)).replace(/[,.;:\s]+$/, "") + "…";
}
function scheme(p: Plaque) {
  const m = /^administered by English Heritage[^,]*, (.+)$/.exec(p.org);
  if (!m) return p.org;
  return m[1] === "English Heritage" ? m[1] : `${m[1]}, now in English Heritage's scheme`;
}

// ------------------------------------------------------------------ filtering
function km(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const inArea = (p: Plaque) => { const a = AREAS[area]; return km(p.lat, p.lng, a[1], a[2]) <= a[3]; };
function matches(p: Plaque) {
  if (starOnly && !isStar(p)) return false;
  if (colours.size && !colours.has(p.colour || "unknown")) return false;
  if (subjects.size && !subjects.has(p.category || "other")) return false;
  if (area && !inArea(p)) return false;
  return !query || query.split(/\s+/).every((t) => p.hay.includes(t));
}
const anyFilter = () => !!(query || starOnly || colours.size || subjects.size || area);

function geojson(list: Plaque[]) {
  return {
    type: "FeatureCollection",
    features: list.map((p) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] },
      properties: { id: p.id, icon: `${p.colour || "unknown"}${isStar(p) ? "*" : ""}`, star: isStar(p) ? 1 : 0, name: clip(p.name, 34) },
    })),
  };
}

function refresh(fit = true) {
  shown = plaques.filter(matches);
  listLimit = 40;
  map?.getSource("plaques")?.setData(geojson(shown));
  if (map && fit && anyFilter() && shown.length) {
    const b = new gl.LngLatBounds();
    shown.forEach((p) => b.extend([p.lng, p.lat]));
    map.fitBounds(b, { padding: small() ? 40 : 70, maxZoom: 16, duration: 900 });
  }
  const n = colours.size + subjects.size;
  filterBtn.querySelector("b")!.textContent = n ? String(n) : "";
  starBtn.setAttribute("aria-pressed", String(starOnly));
  resetBtn.hidden = !anyFilter();
  areaBtn.hidden = !area;
  if (area) areaBtn.querySelector("span")!.textContent = cap(AREAS[area][0]);
  filterPanel.querySelectorAll<HTMLElement>("button[data-kind]").forEach((b) =>
    b.setAttribute("aria-pressed", String((b.dataset.kind === "colour" ? colours : subjects).has(b.dataset.key!))));
  syncUrl();
  renderList();
}

function syncUrl(hash?: string) {
  const u = new URL(location.href);
  const set = (k: string, v: string) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
  set("q", query && searchEl.value.trim()); set("area", area);
  set("subject", [...subjects].join(",")); set("colour", [...colours].join(","));
  if (hash !== undefined) u.hash = hash;
  history.replaceState(null, "", u);
}

// ------------------------------------------------------------------ side list
function inView(): Plaque[] {
  if (!map) return shown;
  const b = map.getBounds();
  return shown.filter((p) => b.contains([p.lng, p.lat]));
}
function renderList() {
  const view = inView();
  const c = here ?? (map ? [map.getCenter().lng, map.getCenter().lat] as [number, number] : LONDON);
  const near = (p: Plaque) => km(p.lat, p.lng, c[1], c[0]);
  if (sortEl.value === "name") view.sort((a, b) => a.name.localeCompare(b.name));
  else if (sortEl.value === "new") view.sort((a, b) => (Number(b.erected) || 0) - (Number(a.erected) || 0));
  else view.sort((a, b) => near(a) - near(b));
  const where = area ? ` in ${AREAS[area][0]}` : "";
  countEl.textContent = view.length === shown.length
    ? `${num(shown.length)} plaque${shown.length === 1 ? "" : "s"}${where}`
    : `${num(view.length)} of ${num(shown.length)}${where} in view`;
  if (!view.length) {
    listEl.innerHTML = `<li class="pm-none">${shown.length ? "Nothing in this part of the map. Move it or zoom out." : "No plaque matches that. Try a surname, a street or a job."}</li>`;
    moreBtn.hidden = true;
    return;
  }
  listEl.innerHTML = view.slice(0, listLimit).map((p) => `
    <li><button type="button" data-id="${p.id}"${p.id === openId ? ' aria-current="true"' : ""}>
      ${thumb(p)}
      <span class="pm-li-main"><span class="pm-li-name">${esc(p.name)}</span>
      <span class="pm-li-sub">${esc(p.line || p.address || p.org)}</span>
      ${p.line && p.address ? `<span class="pm-li-sub">${esc(clip(p.address, 46))}</span>` : ""}</span>
      ${here ? `<span class="pm-li-km">${distance(near(p))}</span>` : isStar(p) ? `<span class="pm-li-star" title="In our guide">★</span>` : ""}
    </button></li>`).join("");
  moreBtn.hidden = view.length <= listLimit;
}
const distance = (d: number) => (d < 1 ? `${Math.max(10, Math.round(d * 100) * 10)} m` : `${d.toFixed(1)} km`);

// Out-of-copyright portraits only: the list has no room for a credit line.
const FREE = /^(public domain|cc0|no restrictions|pd)/i;
function thumb(p: Plaque) {
  const m = p.portrait ? media[p.portrait] : undefined;
  const ring = `style="--pc:${hex(p.colour || "unknown")}"`;
  return m && FREE.test(m.lic)
    ? `<span class="pm-dot has-img" ${ring}><img src="${esc(size(m.src, 120))}" alt="" loading="lazy" width="40" height="40" onerror="this.remove()"></span>`
    : `<span class="pm-dot" ${ring}></span>`;
}
const size = (src: string, w: number) => src.replace(/\/500px-/, `/${w}px-`);

// ---------------------------------------------------------------------- card
function credit(file: string, m: Photo) {
  const cc = /^CC BY(-SA)? (\d\.\d)/.exec(m.lic);
  const lic = cc ? `<a href="https://creativecommons.org/licenses/by${(cc[1] ?? "").toLowerCase()}/${cc[2]}/" target="_blank" rel="noopener license">${esc(m.lic)}</a>` : esc(m.lic);
  return `<a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(" ", "_"))}" target="_blank" rel="noopener">${esc(clip(m.by, 36))}</a>, ${lic}`;
}
function drawn(p: Plaque) {
  const c = p.colour || "unknown";
  const dates = p.line.match(/\d{3,4}–\d{3,4}/)?.[0] ?? "";
  return `<div class="pm-drawn${PALE.has(c) ? " is-pale" : ""}${c === "film cell" ? " is-film" : ""}" style="--pc:${hex(c)}" aria-hidden="true">
    <span class="pm-drawn-name">${esc(clip(p.name, 44))}</span>${dates ? `<span>${dates}</span>` : ""}</div>`;
}
function cardHtml(p: Plaque, group: Plaque[]) {
  const photo = p.photo ? media[p.photo] : undefined, portrait = p.portrait ? media[p.portrait] : undefined;
  const facts = [p.erected && `Put up in ${esc(p.erected)}`, p.org && esc(scheme(p))].filter(Boolean).join(" · ");
  const at = group.indexOf(p);
  const credits = [photo && `Plaque: ${credit(p.photo!, photo)}`, portrait && `Portrait: ${credit(p.portrait!, portrait)}`].filter(Boolean).join(" · ");
  const to = `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.lat},${p.lng}`;
  return `<article class="pm-card" aria-label="${esc(p.name)}" style="--pc:${hex(p.colour || "unknown")}">
    <div class="pm-card-top${photo ? " has-photo" : ""}">
      ${photo ? `<img class="pm-card-photo" src="${esc(photo.src)}" alt="The plaque: ${esc(clip(p.inscription, 110))}">` : drawn(p)}
      ${portrait ? `<img class="pm-card-face" src="${esc(size(portrait.src, 250))}" alt="${esc(p.subject || p.name)}">` : ""}
      ${group.length > 1 ? `<div class="pm-pager"><button type="button" data-step="-1" aria-label="Previous plaque here">‹</button><span>${at + 1} of ${group.length} here</span><button type="button" data-step="1" aria-label="Next plaque here">›</button></div>` : ""}
    </div>
    <div class="pm-card-body">
      <h3>${esc(p.name)}</h3>
      ${p.line ? `<p class="pm-card-line">${esc(p.line)}</p>` : ""}
      <blockquote>${esc(p.inscription)}</blockquote>
      <p class="pm-card-bio" hidden></p>
      ${p.address ? `<p class="pm-card-where">${esc(p.address)}</p>` : ""}
      ${facts ? `<p class="pm-card-facts">${facts}</p>` : ""}
      ${isStar(p) ? `<a class="pm-card-guide" href="${featured[p.id]}">★ Read the story in our blue plaques guide</a>` : ""}
      <div class="pm-card-actions">
        <a href="${to}" target="_blank" rel="noopener">Directions</a>
        <button type="button" data-walk="${p.id}">Walk from here</button>
        <button type="button" data-share="${p.id}">Share</button>
      </div>
      ${credits ? `<p class="pm-card-credit">${credits}</p>` : ""}
      <p class="pm-card-credit"><a href="https://openplaques.org/plaques/${p.id}" target="_blank" rel="noopener">This plaque on Open Plaques</a></p>
    </div>
  </article>`;
}
async function addBio(root: HTMLElement, p: Plaque) {
  if (!p.wiki) return;
  try {
    const title = encodeURIComponent(decodeURIComponent(p.wiki));
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`);
    if (!r.ok) return;
    const j = await r.json();
    const el = root.querySelector<HTMLElement>(".pm-card-bio");
    if (!el || j.type !== "standard" || !j.extract) return;
    el.innerHTML = `${esc(clip(j.extract, 210))} <a href="https://en.wikipedia.org/wiki/${title}" target="_blank" rel="noopener">${esc(j.title)} on Wikipedia</a> (CC BY-SA)`;
    el.hidden = false;
  } catch { /* the card stands without it */ }
}

function closeCard(keepHash = false) {
  popup?.remove(); popup = null;
  sheet.hidden = true; sheet.innerHTML = "";
  openId = 0;
  map?.getLayer("open-ring") && map.setFilter("open-ring", ["==", ["get", "id"], 0]);
  if (!keepHash) syncUrl("");
}
function openCard(id: number, opts: { group?: Plaque[]; move?: boolean } = {}) {
  const p = byId.get(id);
  if (!p) return;
  if (!shown.includes(p)) { clearFilters(); refresh(false); }
  const group = opts.group ?? shown.filter((x) => km(x.lat, x.lng, p.lat, p.lng) < 0.004);
  closeCard(true);
  openId = id;
  const root = document.createElement("div");
  root.innerHTML = `<button type="button" class="pm-close" aria-label="Close">✕</button>${cardHtml(p, group)}`;
  root.querySelectorAll("img").forEach((img) => img.addEventListener("error", () => {
    if (img.classList.contains("pm-card-photo")) { img.parentElement!.classList.remove("has-photo"); img.outerHTML = drawn(p); } else img.remove();
  }));
  root.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b) return;
    if (b.classList.contains("pm-close")) closeCard();
    else if (b.dataset.step) openCard(group[(group.indexOf(p) + Number(b.dataset.step) + group.length) % group.length].id, { group, move: false });
    else if (b.dataset.walk) startWalk(p);
    else if (b.dataset.share) share(p, b);
  });
  const asSheet = !map || small();
  root.style.setProperty("--card-h", `${Math.round(mapEl.clientHeight * 0.86 - 36)}px`);
  if (asSheet) { sheet.append(root); sheet.hidden = false; sheet.scrollTop = 0; }
  else {
    popup = new gl.Popup({ closeButton: false, closeOnClick: false, maxWidth: "21rem", offset: 20, anchor: "bottom", className: "pm-popup" })
      .setLngLat([p.lng, p.lat]).setDOMContent(root).addTo(map);
  }
  if (map) {
    map.setFilter("open-ring", ["==", ["get", "id"], id]);
    if (opts.move !== false) {
      // Leaves the pin low in the frame on a computer and above the sheet on a phone.
      const h = mapEl.clientHeight;
      map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16), offset: [0, asSheet ? -sheet.offsetHeight / 2 : h * 0.36], duration: 800 });
    }
  }
  syncUrl(`plaque-${id}`);
  addBio(root, p);
  listEl.querySelectorAll("[aria-current]").forEach((x) => x.removeAttribute("aria-current"));
  listEl.querySelector(`[data-id="${id}"]`)?.setAttribute("aria-current", "true");
  if (asSheet) root.querySelector<HTMLElement>(".pm-close")?.focus({ preventScroll: true });
}
async function share(p: Plaque, b: HTMLElement) {
  const url = `${location.origin}${location.pathname}#plaque-${p.id}`;
  try {
    if (navigator.share && small()) { await navigator.share({ title: p.name, url }); return; }
    await navigator.clipboard.writeText(url);
    b.textContent = "Link copied";
    setTimeout(() => (b.textContent = "Share"), 1800);
  } catch { /* closed the share menu */ }
}

// ---------------------------------------------------------------------- walk
const STOPS = 8;
function startWalk(from: Plaque) {
  const left = shown.filter((p) => p !== from && km(p.lat, p.lng, from.lat, from.lng) < 1.5);
  const stops = [from];
  let total = 0;
  while (stops.length < STOPS && left.length) {
    const last = stops[stops.length - 1];
    // Nearest next, but a plaque from our guide or one with a named person wins a close call.
    const cost = (p: Plaque) => km(p.lat, p.lng, last.lat, last.lng) - (isStar(p) ? 0.2 : 0) - (p.subject && p.category !== "other" ? 0.08 : 0);
    left.sort((a, b) => cost(a) - cost(b));
    const next = left.shift()!;
    if (stops.some((s) => km(s.lat, s.lng, next.lat, next.lng) < 0.03)) continue;
    total += km(next.lat, next.lng, last.lat, last.lng);
    stops.push(next);
  }
  if (stops.length < 2) { say("There is no other plaque close enough to walk to."); return; }
  drawWalk(stops, total);
}
function drawWalk(stops: Plaque[], total: number) {
  closeCard();
  const pts = stops.map((p) => [p.lng, p.lat] as [number, number]);
  map?.getSource("walk")?.setData({
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: pts } },
      ...pts.map((c, i) => ({ type: "Feature", properties: { n: String(i + 1) }, geometry: { type: "Point", coordinates: c } })),
    ],
  });
  const at = (p: Plaque) => `${p.lat},${p.lng}`;
  const maps = `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${at(stops[0])}&destination=${at(stops[stops.length - 1])}` +
    (stops.length > 2 ? `&waypoints=${encodeURIComponent(stops.slice(1, -1).map(at).join("|"))}` : "");
  walkEl.innerHTML = `<div class="pm-walk-head"><div><strong>A walk past ${stops.length} plaques</strong><span>About ${distance(total)} in straight lines, a little more on foot</span></div><button type="button" class="pm-close" aria-label="Close the walk">✕</button></div>
    <ol>${stops.map((p) => `<li><button type="button" data-id="${p.id}">${esc(p.name)}<span>${esc(clip(p.address || p.line, 46))}</span></button></li>`).join("")}</ol>
    <a class="pm-btn-solid" href="${maps}" target="_blank" rel="noopener">Open the route in Google Maps</a>`;
  walkEl.hidden = false;
  shell.classList.add("has-walk");
  walkEl.querySelector(".pm-close")!.addEventListener("click", endWalk);
  if (small()) setView("list");
  if (map) {
    const b = new gl.LngLatBounds();
    pts.forEach((c) => b.extend(c));
    map.fitBounds(b, { padding: 70, maxZoom: 17, duration: 900 });
  }
}
function endWalk() {
  walkEl.hidden = true;
  shell.classList.remove("has-walk");
  map?.getSource("walk")?.setData({ type: "FeatureCollection", features: [] });
}

// ------------------------------------------------------------------ controls
let msgTimer = 0;
function say(text: string) {
  msgEl.textContent = text; msgEl.hidden = false;
  clearTimeout(msgTimer);
  msgTimer = window.setTimeout(() => (msgEl.hidden = true), 4500);
}
function setView(v: "map" | "list") {
  shell.dataset.view = v;
  $("pm-toggle").textContent = v === "map" ? "List" : "Map";
  if (v === "map") requestAnimationFrame(() => map?.resize());
}
function clearFilters() {
  query = ""; searchEl.value = ""; starOnly = false; area = ""; colours.clear(); subjects.clear();
}
function buildFilters() {
  const tally = (key: (p: Plaque) => string) => plaques.reduce((m, p) => m.set(key(p), (m.get(key(p)) ?? 0) + 1), new Map<string, number>());
  const s = tally((p) => p.category || "other");
  $("pm-subjects").innerHTML = Object.keys(SUBJECTS).filter((k) => s.get(k))
    .map((k) => `<button type="button" data-kind="subject" data-key="${k}" aria-pressed="false">${esc(SUBJECTS[k])}<i>${num(s.get(k)!)}</i></button>`).join("");
  $("pm-colours").innerHTML = [...tally((p) => p.colour || "unknown")].filter(([, n]) => n > 2).sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `<button type="button" data-kind="colour" data-key="${esc(k)}" aria-pressed="false"><em style="background:${hex(k)}"></em>${esc(k === "unknown" ? "Not recorded" : cap(k))}<i>${num(n)}</i></button>`).join("");
}
function locate() {
  if (!navigator.geolocation) { say("Your browser does not share a location."); return; }
  say("Finding you…");
  navigator.geolocation.getCurrentPosition((pos) => {
    here = [pos.coords.longitude, pos.coords.latitude];
    msgEl.hidden = true;
    if (km(here[1], here[0], LONDON[1], LONDON[0]) > 45) { here = null; say("You look a long way from London, so the map has stayed put."); return; }
    map?.getSource("here")?.setData({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: here } });
    map?.flyTo({ center: here, zoom: 15.5 });
    sortEl.value = "near";
    renderList();
  }, () => say("No location shared. Search for a street or an area instead."), { enableHighAccuracy: true, timeout: 10000 });
}
function surprise() {
  const pool = shown.filter((p) => isStar(p) || (p.wiki && p.portrait));
  const from = pool.length ? pool : shown;
  if (from.length) { if (small()) setView("map"); openCard(from[Math.floor(Math.random() * from.length)].id); }
}

// ------------------------------------------------------------------ typeahead
let options: Plaque[] = [], active = -1;
function closeSuggest() {
  suggestEl.hidden = true; suggestEl.innerHTML = ""; options = []; active = -1;
  searchEl.setAttribute("aria-expanded", "false"); searchEl.removeAttribute("aria-activedescendant");
}
function suggest(raw: string) {
  const q = raw.trim().toLowerCase();
  if (q.length < 2) { closeSuggest(); return; }
  const words = q.split(/\s+/);
  const rank = (p: Plaque) => {
    const n = p.name.toLowerCase();
    return (n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : n.includes(q) ? 2 : 3) - (isStar(p) ? 0.5 : 0);
  };
  options = plaques.filter((p) => words.every((w) => p.hay.includes(w))).sort((a, b) => rank(a) - rank(b)).slice(0, 7);
  if (!options.length) { closeSuggest(); return; }
  active = -1;
  suggestEl.innerHTML = options.map((p, i) => `<li id="pm-opt-${i}" role="option" aria-selected="false" data-id="${p.id}">${thumb(p)}<span class="pm-li-main"><span class="pm-li-name">${esc(p.name)}</span><span class="pm-li-sub">${esc(clip(p.address || p.line, 44))}</span></span></li>`).join("");
  suggestEl.hidden = false;
  searchEl.setAttribute("aria-expanded", "true");
}
function pick(p: Plaque) {
  closeSuggest();
  clearFilters(); searchEl.value = p.name;
  if (small()) setView("map");
  refresh(false);
  openCard(p.id);
}

function wire() {
  let t = 0;
  searchEl.addEventListener("input", () => {
    clearTimeout(t);
    t = window.setTimeout(() => { suggest(searchEl.value); query = searchEl.value.trim().toLowerCase(); refresh(); }, 160);
  });
  searchEl.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSuggest();
    if (e.key === "Enter") { e.preventDefault(); if (active >= 0) pick(options[active]); else closeSuggest(); }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length) {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      [...suggestEl.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
      searchEl.setAttribute("aria-activedescendant", `pm-opt-${active}`);
    }
  });
  suggestEl.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>("li[data-id]");
    if (li) pick(byId.get(Number(li.dataset.id))!);
  });
  document.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest(".pm-searchbox")) closeSuggest(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) closeCard(); });

  const openFrom = (e: Event) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-id]");
    if (!b) return;
    if (small()) setView("map");
    openCard(Number(b.dataset.id));
  };
  listEl.addEventListener("click", openFrom);
  walkEl.addEventListener("click", openFrom);
  moreBtn.addEventListener("click", () => { listLimit += 60; renderList(); });
  sortEl.addEventListener("change", renderList);
  filterBtn.addEventListener("click", () => {
    filterPanel.hidden = !filterPanel.hidden;
    filterBtn.setAttribute("aria-expanded", String(!filterPanel.hidden));
  });
  filterPanel.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-kind]");
    if (!b) return;
    const set = b.dataset.kind === "colour" ? colours : subjects, k = b.dataset.key!;
    set.has(k) ? set.delete(k) : set.add(k);
    closeCard(); refresh();
  });
  starBtn.addEventListener("click", () => { starOnly = !starOnly; closeCard(); refresh(); });
  resetBtn.addEventListener("click", () => {
    clearFilters(); closeCard(); refresh(false);
    map?.easeTo({ center: LONDON, zoom: small() ? 11 : 11.8 });
  });
  areaBtn.addEventListener("click", () => { area = ""; refresh(false); });
  $("pm-near").addEventListener("click", locate);
  $("pm-random").addEventListener("click", surprise);
  $("pm-toggle").addEventListener("click", () => setView(shell.dataset.view === "map" ? "list" : "map"));
  addEventListener("hashchange", openFromHash);
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#plaque-"]').forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    shell.scrollIntoView({ block: "start" });
    if (small()) setView("map");
    openCard(Number(a.hash.slice(8)));
  }));
}
function openFromHash() {
  const m = /^#plaque-(\d+)$/.exec(location.hash);
  if (m && Number(m[1]) !== openId) openCard(Number(m[1]));
}

// ----------------------------------------------------------------------- map
const LIB = "https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl";
function loadMapLibre(): Promise<any> {
  const w = window as any;
  if (w.maplibregl) return Promise.resolve(w.maplibregl);
  const css = document.createElement("link");
  css.rel = "stylesheet"; css.href = `${LIB}.css`;
  document.head.append(css);
  return new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = `${LIB}.js`; s.onload = () => ok(w.maplibregl); s.onerror = no;
    document.head.append(s);
  });
}

// A little enamel plaque: disc, inner ring and three lines of lettering.
function plaqueIcon(colour: string, star: boolean): ImageData {
  const n = 72, c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!, m = n / 2, r = star ? 25 : 27;
  const ink = PALE.has(colour) ? "rgb(14 27 44 / .75)" : "rgb(255 255 255 / .92)";
  const film = colour === "film cell";
  const shape = (s: number) => { g.beginPath(); film ? g.roundRect(m - s, m - s * 0.8, s * 2, s * 1.6, 7) : g.arc(m, m, s, 0, 7); };
  g.shadowColor = "rgb(14 27 44 / .38)"; g.shadowBlur = 7; g.shadowOffsetY = 2.5;
  if (star) { g.fillStyle = "#f2a93b"; shape(r + 6.5); g.fill(); g.shadowColor = "transparent"; }
  g.fillStyle = "#fff"; shape(r + 2.5); g.fill();
  g.shadowColor = "transparent";
  if (colour === "red and black" || colour === "multicoloured" || colour === "green and red") {
    const parts = colour === "multicoloured" ? ["#d6392f", "#f2a93b", "#2b7a52", "#1f5fa8", "#6b46c1"] : colour === "green and red" ? ["#2b7a52", "#c0312b"] : ["#c0312b", "#262b38"];
    parts.forEach((p, i) => { g.fillStyle = p; g.beginPath(); g.moveTo(m, m); g.arc(m, m, r, (i / parts.length) * 6.2832, ((i + 1) / parts.length) * 6.2832); g.fill(); });
  } else { g.fillStyle = hex(colour); shape(r); g.fill(); }
  g.strokeStyle = ink; g.lineWidth = 2; shape(r - 5); g.stroke();
  g.fillStyle = ink;
  [[-8, 18], [-1.5, 24], [5, 14]].forEach(([y, w]) => g.fillRect(m - w / 2, m + y, w, 3));
  return g.getImageData(0, 0, n, n);
}

async function startMap() {
  gl = await loadMapLibre();
  const m = new gl.Map({
    container: mapEl, style: "/map-style.json", center: LONDON, zoom: small() ? 11 : 11.8, minZoom: 8.5, maxZoom: 19,
    attributionControl: false, pitchWithRotate: false, dragRotate: false,
    maxBounds: [[-1.4, 50.9], [1.1, 52.1]],
  });
  m.touchZoomRotate.disableRotation();
  m.addControl(new gl.AttributionControl({ compact: small() }), "bottom-right");
  m.addControl(new gl.NavigationControl({ showCompass: false }), "top-right");
  m.addControl(new gl.FullscreenControl({ container: shell }), "top-right");
  await new Promise<void>((ok, no) => { m.once("load", () => ok()); setTimeout(() => no(new Error("map took too long")), 25000); });
  map = m;
  if (import.meta.env.DEV) (window as any).__pm = m;

  const seen = new Set(plaques.map((p) => p.colour || "unknown"));
  for (const c of seen) for (const star of [false, true]) m.addImage(c + (star ? "*" : ""), plaqueIcon(c, star), { pixelRatio: 2 });

  const none = { type: "FeatureCollection", features: [] };
  m.addSource("walk", { type: "geojson", data: none });
  m.addSource("here", { type: "geojson", data: none });
  m.addSource("plaques", { type: "geojson", data: geojson(shown), cluster: true, clusterRadius: 48, clusterMaxZoom: 14 });
  m.addLayer({ id: "walk-line", type: "line", source: "walk", filter: ["==", ["geometry-type"], "LineString"],
    layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#d6392f", "line-width": 4, "line-dasharray": [0.2, 1.8] } });
  m.addLayer({ id: "clusters", type: "circle", source: "plaques", filter: ["has", "point_count"], paint: {
    "circle-color": ["step", ["get", "point_count"], "#1d4e89", 25, "#173f70", 150, "#0e1b2c"],
    "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "point_count"]], 1.4, 14, 5, 17, 12, 24, 30, 34],
    "circle-stroke-width": 3, "circle-stroke-color": "#fff", "circle-opacity": 0.94 } });
  m.addLayer({ id: "cluster-count", type: "symbol", source: "plaques", filter: ["has", "point_count"],
    layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12.5, "text-allow-overlap": true },
    paint: { "text-color": "#fff" } });
  m.addLayer({ id: "open-ring", type: "circle", source: "plaques", filter: ["==", ["get", "id"], 0],
    paint: { "circle-radius": 23, "circle-color": "rgb(214 57 47 / 0.18)", "circle-stroke-color": "#d6392f", "circle-stroke-width": 2.5 } });
  m.addLayer({ id: "pins", type: "symbol", source: "plaques", filter: ["!", ["has", "point_count"]],
    layout: {
      "icon-image": ["get", "icon"], "icon-allow-overlap": true, "symbol-sort-key": ["get", "star"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 14, 0.8, 17, 1.05],
      "text-field": ["step", ["zoom"], "", 15.7, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12,
      "text-anchor": "top", "text-offset": [0, 1.35], "text-optional": true, "text-max-width": 9 },
    paint: { "text-color": "#0e1b2c", "text-halo-color": "#fbf9f5", "text-halo-width": 1.6 } });
  m.addLayer({ id: "walk-stops", type: "circle", source: "walk", filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-radius": 13, "circle-color": "#d6392f", "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
  m.addLayer({ id: "walk-n", type: "symbol", source: "walk", filter: ["==", ["geometry-type"], "Point"],
    layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 12.5, "text-allow-overlap": true }, paint: { "text-color": "#fff" } });
  m.addLayer({ id: "here-dot", type: "circle", source: "here",
    paint: { "circle-radius": 8, "circle-color": "#2f7bf0", "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });

  m.on("click", async (e: any) => {
    const box = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]];
    const hit = m.queryRenderedFeatures(box, { layers: ["pins", "clusters"] });
    const cl = hit.find((f: any) => f.layer.id === "clusters"), pin = hit.find((f: any) => f.layer.id === "pins");
    if (pin) openCard(pin.properties.id);
    else if (cl) {
      const zoom = await m.getSource("plaques").getClusterExpansionZoom(cl.properties.cluster_id);
      m.easeTo({ center: cl.geometry.coordinates, zoom: Math.max(zoom, m.getZoom() + 1) + 0.2 });
    } else if (openId) closeCard();
  });
  for (const l of ["pins", "clusters"]) {
    m.on("mouseenter", l, () => (m.getCanvas().style.cursor = "pointer"));
    m.on("mouseleave", l, () => (m.getCanvas().style.cursor = ""));
  }
  let mt = 0;
  m.on("moveend", () => { clearTimeout(mt); mt = window.setTimeout(renderList, 120); });

  const b3 = $("pm-3d");
  b3.hidden = false;
  b3.addEventListener("click", () => {
    const on = b3.getAttribute("aria-pressed") !== "true";
    b3.setAttribute("aria-pressed", String(on));
    m.setLayoutProperty("buildings-3d", "visibility", on ? "visible" : "none");
    m.easeTo({ pitch: on ? 55 : 0, bearing: on ? -18 : 0, zoom: on ? Math.max(m.getZoom(), 15.8) : m.getZoom(), duration: 1000 });
  });
}

// ---------------------------------------------------------------------- boot
(async () => {
  try {
    const data = await fetch("/plaques.json").then((r) => r.json());
    plaques = data.plaques.map(prepare);
    byId = new Map(plaques.map((p) => [p.id, p]));
  } catch {
    countEl.textContent = "The plaques did not load. Refresh the page to try again.";
    return;
  }
  const qs = new URL(location.href).searchParams;
  searchEl.value = qs.get("q") ?? ""; query = searchEl.value.trim().toLowerCase();
  if (AREAS[qs.get("area") ?? ""]) area = qs.get("area")!;
  qs.get("subject")?.split(",").forEach((s) => s in SUBJECTS && subjects.add(s));
  qs.get("colour")?.split(",").forEach((c) => c && colours.add(c));
  shown = plaques.filter(matches);
  buildFilters();
  wire();
  renderList();
  const photos = fetch("/plaque-media.json").then((r) => r.json()).then((m) => { media = m; }).catch(() => {});
  try { await startMap(); } catch (e) {
    // No WebGL or no map server: the list still works, and cards open over it.
    console.warn(e);
    mapEl.innerHTML = "";
    setView("list");
    shell.classList.add("no-map");
  }
  shell.classList.add("is-ready");
  await photos;
  refresh(!location.hash);
  openFromHash();
})();
export {};
