// The content of the two weekly editions, built from live data. Pure of Deno and Node APIs, so the edge
// function and scripts/mailer/preview-weekly.mjs both import it.
//
//   weekend  "This weekend in London"  drafted Thursday: recommended events running Friday to Sunday,
//                                      up to three deals, one new guide
//   on-sale  "On sale this week"       drafted Monday: tickets going on sale in the next ten days
//
// An edition is stored as {subject, intro, sections[]}. Sections carry the interests they serve, so the
// sender can put each reader's sections first (orderSections).

import { addDays, dayMonth, londonToday, longDate, weekdayOf, MONTHS, WD_FULL } from "../_shared/mail/dates.ts";

export type Query = (sql: string, params?: unknown[]) => Promise<any[]>;
export type FetchJson = (url: string) => Promise<any>;

export interface EditionItem {
  title: string;
  text: string;
  url: string;           // where the title links; our own page for events, the operator for a deal
  when?: string;         // "Until 3 January", "Saturday 12 December, 19:30"
  ticketUrl?: string;
  ticketLabel?: string;  // where ticketUrl lands: "Ticketmaster", "DICE", "Venue site"
}
export interface EditionSection {
  key: string;
  title: string;
  interests: string[];
  items: EditionItem[];
  more?: { text: string; url: string };
}
export interface Edition {
  kind: "weekend" | "on-sale" | "deals" | "new-guides";
  weekOf: string;        // the Friday of the weekend, the Monday of the on-sale week, or the 1st for a monthly
  subject: string;
  intro: string;
  sections: EditionSection[];
}

export const SITE = "https://www.londontravelgeek.co.uk";


// ---------------------------------------------------------------- dates
export { londonToday, addDays };
const weekday = (iso: string) => WD_FULL[weekdayOf(iso)];
const longDay = longDate;
const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);

/** The Friday that starts the weekend a Thursday (or any other day) draft is for: today if it is Friday, else the next one. */
export const fridayOnOrAfter = (iso: string) => addDays(iso, (5 - weekdayOf(iso) + 7) % 7);
/** The Monday of the week the date is in (Sunday counts as the end of that week). */
export const mondayOf = (iso: string) => addDays(iso, -((weekdayOf(iso) + 6) % 7));

// ---------------------------------------------------------------- text helpers
// Notes the data keeps for ourselves never go into an email.
const WORKING_NOTE = /verif|unconfirmed|needs? (checking|confirm)|confirm before|re-?check|not (yet )?confirmed|\btbc\b|\btodo\b|couldn'?t (find|reach)|google/i;

/** The first one or two sentences of a note, at most `max` characters, or "" if it reads like a working note. */
function brief(s: unknown, max = 260): string {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (!t || WORKING_NOTE.test(t)) return "";
  const sentences = t.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((x) => x.trim()) ?? [t];
  let out = "";
  for (const x of sentences) {
    if ((out + " " + x).trim().length > max) break;
    out = (out + " " + x).trim();
    if (out.length > 120) break;
  }
  if (!out) out = t.length > max ? t.slice(0, max).replace(/\s+\S*$/, "") + "..." : t;
  return /[.!?]$/.test(out) ? out : `${out}.`;
}

function priceNote(a: any): string {
  const p = String(a["Price Per Person"] ?? "").trim();
  if (!p || /check|^tbc|^ticketed|varies/i.test(p) || WORKING_NOTE.test(p)) return "";
  if (/^free/i.test(p)) return "Free.";
  return `${p.replace(/\.$/, "")}.`;
}
function bookingNote(a: any): string {
  const b = String(a["Booking Required"] ?? "").toLowerCase();
  if (b === "required") return "Book ahead.";
  if (b === "recommended") return "Booking recommended.";
  if (b === "walk-in") return "No booking needed.";
  return "";
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------------------------------------------------------------- the weekend
const GROUPS: { key: string; title: string; interests: string[]; types: string[]; cap: number }[] = [
  { key: "exhibitions", title: "Exhibitions", interests: ["art", "museums", "history-royalty"], types: ["exhibition", "installation", "ceremony"], cap: 6 },
  { key: "markets", title: "Markets and seasonal", interests: ["food-markets", "shopping", "family"], types: ["seasonal", "market"], cap: 6 },
  { key: "music", title: "Music, festivals and shows", interests: ["nightlife", "theatre", "film"], types: ["festival", "concert", "immersive-theatre", "dining-experience", "secret-cinema", "film"], cap: 6 },
  // Sport last (Rob, 19 Dec 2026): most readers come for the rest.
  { key: "sport", title: "Sport", interests: ["sport"], types: ["sport", "sporting-event"], cap: 5 },
];

/** "Until 3 January", "Starts Friday 11 December, until 3 January", "Saturday 12 December". */
function whenLabel(s: string | null, e: string | null, fri: string): string {
  const end = e ?? s;
  if (!s || !end) return "";
  if (s === end) return longDay(s);
  const starts = s >= fri;
  if (starts) return `Starts ${longDay(s)}${e ? `, until ${dayMonth(end)}` : ""}`;
  return `Until ${longDay(end)}`;
}

export async function buildWeekend(query: Query, today: string): Promise<Edition> {
  const fri = fridayOnOrAfter(today), sun = addDays(fri, 2);
  const events = await query(
    `select e.id, e.name, e.type, e.venue_name, to_char(e.starts_on, 'YYYY-MM-DD') as starts_on,
            to_char(e.ends_on, 'YYYY-MM-DD') as ends_on, e.url, e.attributes
       from events e
      where e.recommended and e.type <> 'exhibition-convention'
        and e.starts_on <= $2::date and coalesce(e.ends_on, e.starts_on) >= $1::date
      order by e.starts_on, e.id`,
    [fri, sun],
  );
  const guides = new Set((await query("select slug from articles where not draft")).map((r) => String(r.slug)));

  // What the last two editions that went out already carried. Anything in both is left out this week, so a long
  // run appears at most two weekends in a row (Rob, 19 Dec 2026) and the space goes to something new.
  const prior = await query(
    `select sections from newsletter_editions
      where kind = 'weekend' and week_of < $1::date and status in ('approved', 'sent')
      order by week_of desc limit 2`,
    [fri],
  );
  const titlesOf = (secs: any) => new Set<string>((Array.isArray(secs) ? secs : [])
    .filter((s: any) => !["deal", "guide", "links"].includes(s.key))
    .flatMap((s: any) => (s.items ?? []).map((i: any) => String(i.title).toLowerCase())));
  const [last, before] = [titlesOf(prior[0]?.sections), titlesOf(prior[1]?.sections)];
  const shownTwice = (name: string) => prior.length === 2 && last.has(name) && before.has(name);

  const groupOf = (e: any) => GROUPS.find((g) => g.types.includes(String(e.type)));
  const isFree = (e: any) => priceNote(e.attributes ?? {}) === "Free.";
  // On only this weekend: the whole run falls between Friday and Sunday.
  const onlyThisWeekend = (e: any) => e.starts_on >= fri && String(e.ends_on ?? e.starts_on) <= sun;

  const sections: EditionSection[] = [];
  const seen = new Set<string>();
  // One-off and newly starting events first, then what is closing soonest; a run that has been on for months goes last.
  const bySoonest = (a: any, b: any) => {
    const rank = (e: any) => (e.starts_on >= fri ? 0 : 1);
    return rank(a) - rank(b) || String(a.ends_on ?? a.starts_on).localeCompare(String(b.ends_on ?? b.starts_on)) || String(a.name).localeCompare(String(b.name));
  };

  function toItem(e: any): EditionItem | null {
    const g = groupOf(e);
    if (!g) return null;
    const key = String(e.name).toLowerCase();
    if (seen.has(key) || shownTwice(key)) return null;
    // An entry has to say what the thing is. Major sport comes from the calendar with no write-up and is let through.
    if (!brief(e.attributes?.["Why Go"]) && g.key !== "sport") return null;
    seen.add(key);
    const a = e.attributes ?? {};
    const guideSlug = String(a.guide || a["Area Guide"] || "").trim();
    const own = guideSlug && guides.has(guideSlug) ? `${SITE}/articles/${guideSlug}/` : "";
    const url = own || (g.key === "sport" ? `${SITE}/whats-on/big-events/` : `${SITE}/whats-on/`);
    const venue = e.venue_name ? `At ${String(e.venue_name).replace(/\.$/, "")}.` : "";
    const why = brief(a["Why Go"]);
    const price = priceNote(a);
    const priceDup = !price || (!!why && (price === "Free." ? /\bfree\b/i.test(why) : why.includes(price.replace(/\.$/, "").slice(0, 12))));
    // A ballot, resale or queue note is what decides a visit, so it is kept when the write-up has one.
    const op = brief(a["Operational Summary"], 200).split(/(?<=[.!?])\s/)[0];
    const decisive = /ballot|resale|sold out|waiting list|cancel|queue|arrive|doors/i.test(op) ? op : "";
    const parts = [why || venue, priceDup ? "" : price, decisive ? "" : bookingNote(a), decisive].filter(Boolean);
    const ticket = String(a["Booking URL"] || "").trim() || (/required|recommended/i.test(String(a["Booking Required"] ?? "")) ? String(e.url || a.Website || "").trim() : "");
    return {
      title: String(e.name), url, when: whenLabel(e.starts_on, e.ends_on, fri),
      text: parts.join(" "),
      ...(ticket && /^https?:\/\//.test(ticket) ? { ticketUrl: ticket, ticketLabel: "Venue's booking page" } : {}),
    };
  }
  function pick(rows: any[], cap: number): EditionItem[] {
    const items: EditionItem[] = [];
    for (const e of [...rows].sort(bySoonest)) {
      const it = toItem(e);
      if (it) items.push(it);
      if (items.length >= cap) break;
    }
    return items;
  }

  // 1. Only this weekend: one-offs and short runs that will be gone by Monday. Always first (orderSections pins it).
  const only = pick(events.filter(onlyThisWeekend), 6);
  if (only.length) sections.push({ key: "only", title: "Only this weekend", interests: [], items: only });
  // 2. Free this weekend.
  const free = pick(events.filter(isFree), 5);
  if (free.length) sections.push({ key: "free", title: "Free this weekend", interests: ["free"], items: free });
  // 3. The rest by kind; sport last (Rob, 19 Dec 2026).
  for (const g of GROUPS) {
    const items = pick(events.filter((e) => g.types.includes(String(e.type))), g.cap);
    if (items.length) sections.push({ key: g.key, title: g.title, interests: g.interests, items });
  }

  // Up to three deals of different kinds (brunch, a set menu, one for families) that run on a weekend, at an open place, checked recently.
  const deals = await query(
    `select d.id, d.place_name, d.type, d.offer, d.price, d.days, d.times, d.conditions, d.branches, d.source_url
       from deals d join places p on p.id = d.place_id
      where p.status = 'open' and d.source_url is not null and d.offer is not null
        and d.type in ('bottomless','set-menu','pre-theatre','kids-eat-free','day-deal','meal-deal','two-for-one')
        and (d.ends_on is null or d.ends_on >= $1::date) and (d.starts_on is null or d.starts_on <= $2::date)
        and d.last_checked >= $1::date - 60
      order by d.id`,
    [fri, sun],
  );
  const weekendDeal = deals.filter((d) => {
    const days = String(d.days ?? "");
    const cond = String(d.conditions ?? "");
    // It has to run on a Saturday or Sunday: "Monday to Friday" is a weekday deal, not this weekend's.
    return /sat|sun|every ?day|daily|7 days|all week/i.test(days) && !/not available|not valid|excluding|except/i.test(cond)
      && !WORKING_NOTE.test(`${d.offer} ${days} ${cond}`) && /^https?:\/\//.test(String(d.source_url));
  });
  // One of each kind, rotated by the weekend so the picks change week to week.
  const KINDS = [["bottomless"], ["set-menu", "pre-theatre", "meal-deal", "day-deal", "two-for-one"], ["kids-eat-free"]];
  const picks = KINDS.map((types) => weekendDeal.filter((d) => types.includes(String(d.type))))
    .filter((pool) => pool.length).map((pool) => pool[hash(fri) % pool.length]);
  if (picks.length) {
    sections.push({
      key: "deal", title: picks.length > 1 ? "Deals this weekend" : "One deal", interests: ["food-markets", "free"],
      items: picks.map((d) => {
        const price = String(d.price ?? "").trim();
        const offer = String(d.offer).replace(/\.$/, "");
        const where = d.branches && !/^all$/i.test(String(d.branches)) ? ` (${String(d.branches)})` : "";
        const when = [String(d.days ?? "").trim(), String(d.times ?? "").trim()].filter(Boolean).map((s, i) => (i ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(", ");
        return {
          title: `${d.place_name}${where}`, url: String(d.source_url),
          text: `${offer}${price && !/^free$/i.test(price) && !offer.includes(price.split(/[ /]/)[0]) ? ` (${price})` : ""}.${when ? ` ${when}.` : ""}`,
        };
      }),
      more: { text: "More restaurant deals.", url: `${SITE}/articles/restaurant-deals-london/` },
    });
  }

  // One guide published in the last seven days, the most recent.
  const fresh = await query(
    `select slug, title, category, url, to_char(published_at, 'YYYY-MM-DD') as published_at
       from articles where not draft and published_at <= $1::date and published_at > $1::date - 7
      order by published_at desc, slug`,
    [today],
  );
  if (fresh.length) {
    const top = fresh.filter((r) => r.published_at === fresh[0].published_at);
    const g = top[hash(fri) % top.length];
    sections.push({
      key: "guide", title: "New on the site", interests: [],
      items: [{ title: String(g.title), url: String(g.url ?? `${SITE}/articles/${g.slug}/`), text: `Published ${longDay(String(g.published_at))}${g.category ? `, in ${String(g.category).toLowerCase()}` : ""}.` }],
    });
  }

  const n = sections.filter((s) => ["only", "free", "sport", "exhibitions", "markets", "music"].includes(s.key)).reduce((t, s) => t + s.items.length, 0);
  // One closing link rather than one under every section. A section with no title and no items prints only this.
  sections.push({ key: "links", title: "", interests: [], items: [], more: { text: "Everything on, by date, is on What's On.", url: `${SITE}/whats-on/` } });
  const span = sameMonth(fri, sun) ? `${weekday(fri)} ${Number(fri.slice(8))} to ${weekday(sun)} ${dayMonth(sun)}` : `${longDay(fri)} to ${longDay(sun)}`;
  return {
    kind: "weekend", weekOf: fri,
    subject: `This weekend in London: ${dayMonth(fri)} to ${dayMonth(sun)}`,
    intro: n
      ? `What is on in London from ${span}, picked from the events we track.`
      : `Nothing on our events list runs from ${span}. The listings page has the full weekend.`,
    sections,
  };
}

// ---------------------------------------------------------------- on sale
// The same non-event rule as src/lib/major-events.mjs: hospitality and parking packages are not shows.
const ADD_ON = /\b(vip|hospitality|packages?|parking|upgrades?|premium seats?)\b/i;
const CAT_GROUPS: { key: string; title: string; interests: string[]; cats: string[]; cap: number }[] = [
  { key: "sport", title: "Sport", interests: ["sport"], cats: ["sport"], cap: 6 },
  { key: "music", title: "Gigs and club nights", interests: ["nightlife"], cats: ["music", "club night", "festival"], cap: 8 },
  { key: "stage", title: "Theatre, comedy, dance and opera", interests: ["theatre"], cats: ["theatre", "comedy", "dance", "opera"], cap: 6 },
  { key: "classical", title: "Classical", interests: ["theatre", "art"], cats: ["classical"], cap: 5 },
  { key: "exhibitions", title: "Exhibitions and talks", interests: ["art", "museums", "history-royalty"], cats: ["exhibition", "expo", "talk"], cap: 4 },
  { key: "more", title: "Family, film and the rest", interests: ["family", "film"], cats: ["family", "film", "other"], cap: 4 },
];

const clock = (t: string) => (/^\d{1,2}:\d{2}/.test(t) ? t.slice(0, 5) : "");
/** "Sunday 6 June", with the year when it is not this year's. */
const dateLabel = (iso: string, today: string) => `${longDay(iso)}${iso.slice(0, 4) === today.slice(0, 4) ? "" : ` ${iso.slice(0, 4)}`}`;
/** Presale text arrives with ISO dates in it ("Priority from O2 2026-12-09"). */
const prettyDates = (s: string) => s.replace(/(\d{4})-(\d{2})-(\d{2})/g, (_m, y, mo, d) => `${Number(d)} ${MONTHS[Number(mo) - 1]}`);

export async function buildOnSale(fetchJson: FetchJson, today: string): Promise<Edition> {
  const monday = mondayOf(today);
  const from = today > monday ? today : monday;
  const to = addDays(from, 9);
  const listings = await fetchJson(`${SITE}/whats-on/listings.json`);
  const cats: string[] = listings.cats, venues: string[][] = listings.venues;

  // One line per show per release day: forty nights going on sale together is one line with its first date.
  const byKey = new Map<string, { row: any[]; runs: number }>();
  for (const r of listings.rows as any[][]) {
    const day = r[7];
    if (!day || day < from || day > to || ADD_ON.test(String(r[2]))) continue;
    const key = `${day}|${r[4]}|${String(r[2]).toLowerCase()}`;
    const seen = byKey.get(key);
    if (seen) { seen.runs++; if (r[0] < seen.row[0]) seen.row = r; continue; }
    byKey.set(key, { row: r, runs: 1 });
  }
  const all = [...byKey.values()];
  // Presale and Ticketmaster or DICE listings are the likelier headliners; small-venue lunchtime concerts go last.
  const weight = (x: { row: any[] }) => (x.row[14] ? 0 : 1) + (x.row[11] === "Ticketmaster" || x.row[11] === "DICE" ? 0 : 2);
  const byDay = (a: { row: any[] }, b: { row: any[] }) => a.row[7].localeCompare(b.row[7]) || String(a.row[2]).localeCompare(String(b.row[2]));

  const sections: EditionSection[] = [];
  for (const g of CAT_GROUPS) {
    const rows = all.filter((x) => g.cats.includes(cats[x.row[3]] ?? "other"));
    if (!rows.length) continue;
    const picked = [...rows].sort((a, b) => weight(a) - weight(b) || byDay(a, b)).slice(0, g.cap).sort(byDay);
    sections.push({
      key: g.key, title: g.title, interests: g.interests,
      items: picked.map(({ row: r, runs }) => {
        const venue = venues[r[4]]?.[0] ?? "";
        const t = clock(r[1]);
        const money = (n: number) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;
        const price = r[5] != null ? (r[6] != null && r[6] !== r[5] ? `${money(r[5])} to ${money(r[6])}` : `from ${money(r[5])}`) : "";
        const when = `${dateLabel(r[0], today)}${t ? `, ${t}` : ""}`;
        const show = runs > 1 ? `${runs} dates from ${when}` : when;
        const link = String(r[10] ?? "");
        return {
          title: String(r[2]),
          url: `${SITE}/whats-on/on-sale/#on-${r[7]}`,
          when: `On sale ${longDay(r[7])}`,
          text: [venue ? `${venue}, ${show}.` : `${show}.`, price ? `Tickets ${price}.` : "", r[14] ? `Presales: ${prettyDates(String(r[14]))}.` : ""].filter(Boolean).join(" "),
          ...(/^https?:\/\//.test(link) ? { ticketUrl: link, ticketLabel: String(r[11] || "Venue site") } : {}),
        };
      }),
    });
  }
  if (sections.length) {
    const extra = all.length - sections.reduce((t, s) => t + s.items.length, 0);
    sections.push({
      key: "links", title: "", interests: [], items: [],
      more: { text: extra > 0 ? `${extra} more are listed on the on-sale page.` : "The full list is on the on-sale page.", url: `${SITE}/whats-on/on-sale/` },
    });
  }
  const span = `${longDay(from)} to ${longDay(to)}`;
  const lead = [...all].sort((a, b) => weight(a) - weight(b) || byDay(a, b)).filter((x) => String(x.row[2]).length <= 40).slice(0, 2).map((x) => String(x.row[2]));
  return {
    kind: "on-sale", weekOf: monday,
    subject: lead.length ? `On sale this week: ${lead.join(", ")} and more` : "On sale this week in London",
    intro: all.length
      ? `${all.length} ${all.length === 1 ? "show goes" : "shows go"} on sale in London from ${span}. Each line gives the day tickets are released, the first performance and where to buy.`
      : `No tickets in our listings go on sale from ${span}. The on-sale page keeps the full list.`,
    sections,
  };
}

// ---------------------------------------------------------------- per-reader order
/** Sections that match the reader's interests come first, most matches first; ties keep the edition's order. */
export function orderSections(sections: EditionSection[], interests: string[]): EditionSection[] {
  const mine = new Set(interests.map((i) => i.toLowerCase()));
  const score = (s: EditionSection) => (s.key === "only" ? 1000 : s.interests.filter((i) => mine.has(i)).length);
  return sections.map((s, i) => ({ s, i })).sort((a, b) => score(b.s) - score(a.s) || a.i - b.i).map((x) => x.s);
}
