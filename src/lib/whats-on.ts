// Rendering for the event listings, shared by the build (pages that print
// listings into their HTML, so search engines and no-JS readers see them) and
// the browser (the What's On page's filters). One function, so a row looks the
// same wherever it appears.
//
// Row layout matches scripts/listings/export-site.mjs.
import { ticketmasterLink } from "./ticketmaster.mjs";

export type Row = [
  date: string, time: string, title: string, cat: number, venue: number,
  priceFrom: number | null, priceTo: number | null,
  onSaleFrom: string, avail: number, run: string, url: string, linkLabel: string,
  firstSeen: string, access: string, presales: string,
];
export type Venue = [name: string, zone: string, station: string];
export type Listings = { generated: string; count: number; cats: string[]; venues: Venue[]; rows: Row[] };
export type Placed = { r: Row; day: string };

export const LABEL: Record<string, string> = {
  music: "Gigs", comedy: "Comedy", theatre: "Theatre", classical: "Classical",
  "club night": "Club nights", dance: "Dance", opera: "Opera", exhibition: "Exhibitions",
  expo: "Exhibitions & shows",
  talk: "Talks", family: "Family", sport: "Sport", film: "Film events", festival: "Festivals",
  other: "Other",
};

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (n: number) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;
export const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const londonDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/London" });

type TheatreShow = { slug: string; name: string; venue: string; firstPreview: string | null; opening: string | null; closing: string | null; bookingFrom: string | null };

/** Adds shows from London Theatre Geek whose booking hasn't opened, unless the listings already carry them. */
export function withTheatreBooking(base: Listings, shows: TheatreShow[]): Listings {
  const cats = [...base.cats];
  const venues = [...base.venues];
  const catIdx = cats.indexOf("theatre");
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const held = new Set(base.rows.filter((r) => r[7]).map((r) => norm(r[2])));
  const rows: Row[] = [];
  for (const s of shows) {
    const start = s.firstPreview || s.opening;
    if (!s.bookingFrom || s.bookingFrom < base.generated || !start || held.has(norm(s.name))) continue;
    let venue = venues.findIndex((v) => v[0] === s.venue);
    if (venue < 0) venue = venues.push([s.venue, "", ""]) - 1;
    rows.push([
      start, "", s.name, catIdx, venue, null, null, s.bookingFrom, 0,
      s.closing && s.closing > start ? `${start} to ${s.closing}` : "",
      `https://www.londontheatregeek.co.uk/shows/${s.slug}`, "London Theatre Geek", base.generated, "", "",
    ]);
  }
  return { ...base, cats, venues, rows: [...base.rows, ...rows], count: base.count + rows.length };
}

/** The first and last day a row covers: one day, or a whole run's span. */
export const span = (r: Row): [string, string] => (r[9] ? (r[9].split(" to ") as [string, string]) : [r[0], r[0]]);

/** Rows on or after `from` (and up to `to`), each placed on the day it shows. */
export function upcoming(rows: Row[], from: string, to = "9999-12-31"): Placed[] {
  const out: Placed[] = [];
  for (const r of rows) {
    const [start, end] = span(r);
    if (end < from || start > to) continue;
    out.push({ r, day: start < from ? from : start });
  }
  return out.sort(byDate);
}

export const byDate = (a: Placed, b: Placed) =>
  a.day.localeCompare(b.day) || (a.r[9] ? 1 : 0) - (b.r[9] ? 1 : 0) || a.r[1].localeCompare(b.r[1]) || a.r[2].localeCompare(b.r[2]);

export function priceText(r: Row) {
  if (r[5] === null) return "";
  if (r[5] === 0 && (r[6] ?? 0) === 0) return "Free";
  if (r[6] === null || r[6] === r[5]) return money(r[5]);
  return `${money(r[5])}–${money(r[6])}`;
}

type Ctx = { data: Listings; today: string; firstRunDay: string; showDate?: boolean; day?: string; page?: string };

function badges(r: Row, { today, firstRunDay }: Ctx) {
  const b: string[] = [];
  if (r[8] === 2) b.push(`<span class="wo__badge wo__badge--sold">Sold out</span>`);
  else if (r[8] === 1) b.push(`<span class="wo__badge wo__badge--few">Few left</span>`);
  if (r[7]) b.push(`<span class="wo__badge wo__badge--soon">On sale ${shortDate(r[7])}</span>`);
  if (r[12] > firstRunDay && r[12] >= addDays(today, -7)) b.push(`<span class="wo__badge wo__badge--new">New</span>`);
  return b.join("");
}

export function itemHtml(r: Row, ctx: Ctx) {
  const { data } = ctx;
  const [venue, z, station] = data.venues[r[4]];
  const cat = data.cats[r[3]];
  const run = r[9] ? span(r) : null;
  const stub = run
    ? `<span class="wo__stub-label">Until</span><span class="wo__stub-time">${esc(shortDate(run[1]))}</span>`
    : `${ctx.showDate && ctx.day ? `<span class="wo__stub-label">${esc(shortDate(ctx.day))}</span>` : ""}<span class="wo__stub-time">${esc(r[1] || "All day")}</span>`;
  const extra = [
    r[14] && `Presales: ${esc(r[14])}`,
    r[13] && `${esc(r[13][0].toUpperCase() + r[13].slice(1))} performance`,
  ].filter(Boolean).join(" · ");
  // Ticketmaster links earn through the affiliate, but the page carries only the plain
  // address and the name of the page the list is on (see src/lib/ticketmaster.mjs).
  const tm = r[10] ? ticketmasterLink(r[10], ctx.page ?? "whats-on") : undefined;
  const link = (cls: string, text: string, label = "") =>
    `<a class="${cls}" href="${esc(tm?.url ?? r[10])}" target="_blank" rel="${tm ? "sponsored nofollow noopener" : "nofollow noopener"}"${tm ? ` data-affiliate="ticketmaster" data-page="${esc(tm.page)}"` : ""}${label ? ` aria-label="${esc(label)}"` : ""}>${esc(text)}</a>`;
  const price = priceText(r);
  const save = `<button type="button" class="save-btn" data-save="${esc(r[2])}" data-save-kind="s" data-save-venue="${esc(venue)}" ${run ? `data-save-until="${esc(run[1])}"` : `data-save-on="${esc(r[0])}"`}>Save</button>`;
  return `<li class="wo__item">
      <div class="wo__stub">${stub}</div>
      <div class="wo__body">
        ${r[10] ? link("wo__title", r[2]) : `<span class="wo__title">${esc(r[2])}</span>`}
        <p class="wo__where">${esc(venue)}${station ? `<span class="wo__sep"> · </span>${esc(station)}` : ""}${z ? ` <span class="wo__zone">Zone ${esc(z)}</span>` : ""}</p>
        <div class="wo__meta"><span class="wo__cat" data-cat="${esc(cat)}">${esc(LABEL[cat] ?? cat)}</span>${badges(r, ctx)}</div>
        ${extra ? `<p class="wo__extra">${extra}</p>` : ""}
      </div>
      <div class="wo__buy">
        ${price ? `<span class="wo__price">${price}</span>` : ""}
        <span class="wo__acts">${save}${r[10] ? link("wo__go", r[11], `${r[2]} on ${r[11]}`) : ""}</span>
      </div>
    </li>`;
}

/** A day heading: the weekday picked out, then the date. */
function dayHeading(day: string, ctx: Omit<Ctx, "day" | "showDate">, tag: string, sayToday: boolean) {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = d.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const isToday = sayToday && day === ctx.today;
  return `<${tag} class="wo__day"><span class="wo__dow">${isToday ? "Today" : dow}</span><span class="wo__date">${isToday ? `${dow} ${date}` : date}</span></${tag}>`;
}

/** A list grouped under day headings (date order), or flat with the date in each row.
 *  Pages built ahead of time pass sayToday: false - "Today" is only true on the day they were built. */
export function listHtml(items: Placed[], ctx: Omit<Ctx, "day" | "showDate">, { grouped = true, headingTag = "h2", sayToday = true } = {}) {
  if (!grouped) {
    return `<ul class="wo__list">${items.map(({ r, day }) => itemHtml(r, { ...ctx, showDate: true, day })).join("")}</ul>`;
  }
  let html = "", current = "";
  for (const { r, day } of items) {
    if (day !== current) {
      if (current) html += "</ul>";
      html += `${dayHeading(day, ctx, headingTag, sayToday)}<ul class="wo__list">`;
      current = day;
    }
    html += itemHtml(r, ctx);
  }
  return current ? html + "</ul>" : html;
}

export const firstRunDayOf = (data: Listings) => data.rows.reduce((m, r) => (r[12] < m ? r[12] : m), "9999");
