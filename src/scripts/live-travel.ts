// Live trains, crowding, lifts and hire bikes for the panels remark-live-travel.mjs builds.
//
// Asks TfL's open API from the reader's browser, as tfl-status.ts does: no key, and nothing is asked until the
// panel is near the screen. Refreshes every 30 seconds while it can be seen. Any part TfL does not answer is
// left out rather than shown as an error.
import { COLOUR, clock } from "../lib/tfl-status";

type Station = { n: string; ids: string[]; hub?: string; at: [number, number] };
type Arrival = { lineId: string; lineName: string; platformName?: string; destinationName?: string; towards?: string; timeToStation: number; vehicleId?: string };
type Lift = { stationUniqueId: string; message: string };
type Bike = { commonName: string; distance: number; additionalProperties: { key: string; value: string }[] };

const API = "https://api.tfl.gov.uk";
const get = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`TfL ${res.status}`);
  return res.json();
};
const ok = <T>(r: PromiseSettledResult<T>): T | null => (r.status === "fulfilled" ? r.value : null);
const el = (tag: string, cls = "", text = "") => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const place = (s: string) => s.replace(/\s+(Underground|DLR|Rail)?\s*Station$/i, "").replace(/\s*\((London|H&C Line|Circle Line|Dist&Picc Line)\)/gi, "").replace(/^London /, "").trim();
const mins = (s: number) => (s < 45 ? "due" : `${Math.max(1, Math.round(s / 60))} min`);

let lifts: Promise<Lift[]> | null = null;
const liftFaults = () => (lifts ??= get<Lift[]>("Disruptions/Lifts/v2").catch((e) => { lifts = null; throw e; }));
// "Star Lane: Step free access is not…" repeats the station, and the phone number is the same on every notice.
// TfL writes some station names in capitals, and with "Underground Station" on the end.
const station = (s: string) => {
  const n = s.replace(/\s+(Underground|DLR|Rail|Overground)?\s*Station$/i, "").trim();
  return n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s-])[a-z]/g, (c) => c.toUpperCase()) : n;
};
const notice = (m: string) => m.replace(/^[^:]{2,60}:\s*/, "").replace(/^No step.free access\s*[-–]\s*(?=step)/i, "").replace(/\s*Call us on [\d ]+ if you need[^.]*\.?/i, "").trim();

function trains(list: Arrival[], here: string) {
  const rows = new Map<string, { line: string; name: string; way: string; next: [string, number][] }>();
  const seen = new Set<string>();
  for (const a of [...list].sort((x, y) => x.timeToStation - y.timeToStation)) {
    const to = place(a.destinationName || a.towards || "");
    if (!to || to === here || /check front/i.test(to)) continue;
    const dup = `${a.lineId}|${a.vehicleId || to}|${Math.round(a.timeToStation / 20)}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    const way = /(north|south|east|west)bound/i.exec(a.platformName ?? "")?.[0].toLowerCase() ?? "";
    const key = `${a.lineId}|${way || to}`;
    const row = rows.get(key) ?? { line: a.lineId, name: a.lineName, way, next: [] };
    if (row.next.length < 3) row.next.push([to, a.timeToStation]);
    rows.set(key, row);
  }
  return [...rows.values()].slice(0, 8);
}

function draw(body: HTMLElement, s: Station, arrivals: Arrival[] | null, crowd: number | null, faults: Lift[] | null, bikes: Bike[] | null) {
  body.textContent = "";
  const rows = arrivals ? trains(arrivals, s.n) : [];
  if (rows.length) {
    const ul = el("ul", "live-travel__trains");
    for (const r of rows) {
      const li = el("li");
      li.style.setProperty("--line-colour", COLOUR[r.line] ?? "#5a6a7d");
      const head = el("span", "live-travel__line", r.name);
      if (r.way) head.append(el("small", "", ` ${r.way}`));
      li.append(head);
      const next = el("span", "live-travel__next");
      const by = new Map<string, number[]>();
      for (const [to, t] of r.next) by.set(to, [...(by.get(to) ?? []), t]);
      by.forEach((times, to) => next.append(next.childNodes.length ? " · " : "", `${to} `, el("b", "", times.map(mins).join(", ").replace(/ min(?=, \d)/g, ""))));
      li.append(next);
      ul.append(li);
    }
    body.append(ul);
  } else {
    body.append(el("p", "live-travel__wait", arrivals ? "No trains are listed here in the next few minutes." : "TfL isn't sending train times just now."));
  }

  const facts = el("ul", "live-travel__facts");
  const fact = (icon: string, title: string, text: string, tone = "") => {
    const li = el("li", tone ? `is-${tone}` : "");
    li.innerHTML = icon;
    const d = el("div");
    d.append(el("strong", "", title), el("span", "", text));
    li.append(d);
    facts.append(li);
    return li;
  };
  if (crowd != null) {
    const pc = Math.round(crowd * 100);
    const word = pc < 25 ? "Quiet" : pc < 50 ? "Steady" : pc < 75 ? "Busy" : "Very busy";
    const li = fact(ICON.people, `${word} station`, `${pc}% of its busiest usual level`);
    const bar = el("i", "live-travel__bar");
    bar.style.setProperty("--full", `${Math.min(100, Math.max(3, pc))}%`);
    li.querySelector("div")!.append(bar);
  }
  if (faults) {
    const mine = faults.filter((f) => s.ids.includes(f.stationUniqueId) || (s.hub && f.stationUniqueId === s.hub));
    if (mine.length) fact(ICON.lift, "Lift out of service", notice(mine[0].message), "bad");
    else fact(ICON.lift, "No lift faults", "None reported by TfL now");
  }
  const dock = bikes?.map((b) => {
    const v = (k: string) => Number(b.additionalProperties.find((p) => p.key === k)?.value ?? 0);
    return { name: b.commonName.replace(/\s+,/g, ",").trim(), m: b.distance, bikes: v("NbBikes"), e: v("NbEBikes") };
  }).filter((b) => b.bikes > 0).sort((a, b) => a.m - b.m)[0];
  if (dock) fact(ICON.bike, `${dock.bikes} hire ${dock.bikes === 1 ? "bike" : "bikes"}${dock.e ? `, ${dock.e} electric` : ""}`, `${dock.name}, ${Math.max(1, Math.round(dock.m / 75))} min walk from the station`);
  if (facts.children.length) body.append(facts);
}

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.5-3.4 2.9-5 6-5s5.500 1.600 6 5"/><path d="M16 5.200a3 3 0 0 1 0 5.600M18 14.500c1.800.700 2.800 2.200 3 4.500"/>'),
  lift: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 10l3-3 3 3M9 14l3 3 3-3"/>'),
  bike: svg('<circle cx="6" cy="16.500" r="3.500"/><circle cx="18" cy="16.500" r="3.500"/><path d="M6 16.500l4-8h5l3 8M10 8.500l4.500 8M9 5.500h2.500M15 8.500l-.700-3H17"/>'),
};

function start(box: HTMLElement) {
  const stations: Station[] = JSON.parse(box.dataset.liveTravel!);
  const body = box.querySelector<HTMLElement>("[data-lt-body]")!, time = box.querySelector<HTMLElement>("[data-lt-time]")!;
  const tabs = [...box.querySelectorAll<HTMLButtonElement>("[data-lt-tab]")];
  let now = 0, turn = 0, visible = false, last = 0;

  async function load() {
    const s = stations[now], mine = ++turn;
    last = Date.now();
    const crowdId = s.ids.find((id) => id.startsWith("940GZZLU"));
    const [arrivals, crowd, faults, bikes] = await Promise.allSettled([
      Promise.allSettled(s.ids.map((id) => get<Arrival[]>(`StopPoint/${id}/Arrivals`))).then((all) => {
        const good = all.map(ok).filter((x): x is Arrival[] => Array.isArray(x));
        if (!good.length) throw new Error("no arrivals");
        return good.flat();
      }),
      crowdId ? get<{ dataAvailable: boolean; percentageOfBaseline: number }>(`crowding/${crowdId}/Live`).then((c) => (c.dataAvailable ? c.percentageOfBaseline : null)) : Promise.resolve(null),
      liftFaults(),
      get<{ places: Bike[] }>(`BikePoint?lat=${s.at[0]}&lon=${s.at[1]}&radius=450`).then((b) => b.places),
    ]);
    if (mine !== turn) return; // the reader has moved to another station
    draw(body, s, ok(arrivals), ok(crowd), ok(faults), ok(bikes));
    time.textContent = `Updated ${clock()}`;
  }

  tabs.forEach((t, i) => {
    t.addEventListener("click", () => {
      now = i;
      tabs.forEach((x, k) => { x.setAttribute("aria-selected", String(k === i)); x.tabIndex = k === i ? 0 : -1; });
      load();
    });
    t.addEventListener("keydown", (e) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step) return;
      const to = tabs[(i + step + tabs.length) % tabs.length];
      to.focus();
      to.click();
    });
  });
  new IntersectionObserver((es) => {
    visible = es[es.length - 1].isIntersecting;
    if (visible && Date.now() - last > 30_000) load();
  }, { rootMargin: "250px" }).observe(box);
  setInterval(() => { if (visible && !document.hidden && Date.now() - last >= 30_000) { lifts = null; load(); } }, 5_000);
}

function startLifts(box: HTMLElement) {
  const body = box.querySelector<HTMLElement>("[data-lt-body]")!, time = box.querySelector<HTMLElement>("[data-lt-time]")!;
  new IntersectionObserver((es, io) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    liftFaults().then((all) => {
      const by = new Map<string, string[]>();
      for (const f of all) {
        const name = station(/^([^:]{2,60}):/.exec(f.message)?.[1] ?? "");
        if (name) by.set(name, [...(by.get(name) ?? []), notice(f.message)]);
      }
      body.textContent = "";
      if (!by.size) body.append(el("p", "live-travel__wait", "TfL reports no lift faults right now."));
      else {
        body.append(el("p", "live-travel__sum", `${by.size} ${by.size === 1 ? "station has" : "stations have"} a lift fault.`));
        const dl = el("dl", "live-travel__lifts");
        for (const [n, m] of [...by].sort((a, b) => a[0].localeCompare(b[0]))) dl.append(el("dt", "", n), el("dd", "", [...new Set(m)].sort((a, b) => b.length - a.length)[0]));
        body.append(dl);
      }
      time.textContent = `Updated ${clock()}`;
    }).catch(() => { body.textContent = ""; body.append(el("p", "live-travel__wait", "TfL isn't sending lift notices just now.")); });
  }, { rootMargin: "250px" }).observe(box);
}

document.querySelectorAll<HTMLElement>("[data-live-travel]").forEach(start);
document.querySelectorAll<HTMLElement>("[data-lift-list]").forEach(startLifts);
