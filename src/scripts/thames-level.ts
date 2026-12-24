// The Thames at Tower Pier now, and over the last day, from the Environment Agency's open gauge readings.
// Shows what the river has done, never what it will do: tide times come from the Port of London Authority.
import { clock } from "../lib/tfl-status";

type Reading = { at: number; level: number };
const GAUGE = "https://environment.data.gov.uk/flood-monitoring/id/measures/0007-level-tidal_level-i-15_min-mAOD/readings";
const NS = "http://www.w3.org/2000/svg";
const el = (tag: string, cls = "", text = "") => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const svg = (tag: string, attrs: Record<string, string | number>, text = "") => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text) n.textContent = text;
  return n;
};
const metres = (n: number) => `${n.toFixed(1)}m`;

/** Turning points: a reading that nothing within two hours beats. */
function turns(rs: Reading[]) {
  const span = 2 * 3600e3;
  return rs.flatMap((r) => {
    if (r.at - rs[0].at < span || rs.at(-1)!.at - r.at < span) return [];
    const near = rs.filter((x) => Math.abs(x.at - r.at) <= span);
    if (near.every((x) => x.level <= r.level)) return [{ ...r, high: true }];
    if (near.every((x) => x.level >= r.level)) return [{ ...r, high: false }];
    return [];
  }).filter((t, i, all) => !i || t.at - all[i - 1].at > span);
}

function draw(body: HTMLElement, rs: Reading[]) {
  const last = rs.at(-1)!, before = rs.at(-3)!, ends = turns(rs);
  const low = ends.filter((t) => !t.high).at(-1), high = ends.filter((t) => t.high).at(-1);
  const change = last.level - before.level;
  const way = Math.abs(change) < 0.08 ? "about to turn or just turned" : change > 0 ? "rising" : "falling";
  body.textContent = "";
  const lead = el("p", "live-travel__sum", `The river is ${way}${low ? `, ${metres(Math.max(0, last.level - low.level))} above the last low water` : ""}.`);
  body.append(lead);

  const W = 640, H = 190, L = 12, R = 12, T = 30, B = 28;
  const lo = Math.min(...rs.map((r) => r.level)) - 0.3, hi = Math.max(...rs.map((r) => r.level)) + 0.2;
  const x = (at: number) => L + ((at - rs[0].at) / (last.at - rs[0].at)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = rs.map((r, i) => `${i ? "L" : "M"}${x(r.at).toFixed(1)} ${y(r.level).toFixed(1)}`).join("");
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "thames-level__chart", "aria-label": `River level over the last ${Math.round((last.at - rs[0].at) / 3600e3)} hours. ${ends.map((t) => `${t.high ? "High" : "Low"} water at ${clock(new Date(t.at))}`).join(", ")}.` });
  s.append(svg("path", { d: `${path}L${x(last.at)} ${H - B}L${L} ${H - B}Z`, class: "thames-level__water" }), svg("path", { d: path, class: "thames-level__line" }));
  for (const t of ends) {
    const at = x(t.at), anchor = at < 50 ? "start" : at > W - 90 ? "end" : "middle";
    s.append(svg("circle", { cx: at, cy: y(t.level), r: 3.5, class: "thames-level__turn" }));
    s.append(svg("text", { x: at, y: t.high ? y(t.level) - 11 : H - 9, "text-anchor": anchor }, `${t.high ? "High" : "Low"} ${clock(new Date(t.at))}`));
  }
  s.append(svg("circle", { cx: x(last.at), cy: y(last.level), r: 6, class: "thames-level__now" }));
  body.append(s);

  const note = el("p", "thames-level__note", `${low && high ? `The last tide moved ${metres(Math.abs(high.level - low.level))} between low and high water. ` : ""}Plan by the next low water time from the `);
  const a = el("a", "", "Port of London Authority") as HTMLAnchorElement;
  a.href = "https://tidepredictions.pla.co.uk/";
  a.rel = "noopener";
  note.append(a, ", not by this chart.");
  body.append(note);
}

document.querySelectorAll<HTMLElement>("[data-thames-level-box]").forEach((box) => {
  const body = box.querySelector<HTMLElement>("[data-lt-body]")!, time = box.querySelector<HTMLElement>("[data-lt-time]")!;
  let last = 0, visible = false;
  async function load() {
    last = Date.now();
    try {
      const since = new Date(Date.now() - 27 * 3600e3).toISOString().slice(0, 16) + ":00Z";
      const res = await fetch(`${GAUGE}?since=${since}&_sorted&_limit=130`);
      if (!res.ok) throw new Error(String(res.status));
      const rs: Reading[] = (await res.json()).items
        .map((i: any) => ({ at: Date.parse(i.dateTime), level: Number(i.value) }))
        .filter((r: Reading) => Number.isFinite(r.level) && Math.abs(r.level) < 8)
        .sort((a: Reading, b: Reading) => a.at - b.at);
      // An old reading is worse than none here: nobody should judge the foreshore by it.
      if (rs.length < 40 || Date.now() - rs.at(-1)!.at > 2 * 3600e3) throw new Error("stale");
      draw(body, rs);
      time.textContent = `Measured at Tower Pier, ${clock(new Date(rs.at(-1)!.at))}`;
    } catch {
      if (body.querySelector("svg") && Date.now() - last < 3600e3) return;
      box.hidden = true;
    }
  }
  new IntersectionObserver((es) => {
    visible = es[es.length - 1].isIntersecting;
    if (visible && Date.now() - last > 900_000) load();
  }, { rootMargin: "250px" }).observe(box);
  setInterval(() => { if (visible && !document.hidden && Date.now() - last > 900_000) load(); }, 60_000);
});
