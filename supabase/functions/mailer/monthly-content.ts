// The two monthly editions, built from live data and reviewed by Rob like the weekly ones (see weekly.ts).
//
//   deals       "London deals"   drafted on the 1st: deals ending this month, then a rotating handful of set menus,
//                                pre-theatre, kids-eat-free, happy hours and money-off deals. Recommended places only.
//   new-guides  "New guides"     drafted on the 2nd: the guides we published last month, newest first.
//
// Pure of Deno and Node APIs, so the edge function and scripts/mailer/kinds/monthly.mjs both import it.
import { addDays, dayMonth, MONTHS } from "../_shared/mail/dates.ts";
import { branchNote, detailsAt } from "./weekly-content.ts";
import type { Edition, EditionItem, EditionSection, Query } from "./weekly-content.ts";

const SITE = "https://www.londontravelgeek.co.uk";
const WORKING_NOTE = /verif|unconfirmed|needs? (checking|confirm)|confirm before|re-?check|not (yet )?confirmed|\btbc\b|\btodo\b|couldn'?t (find|reach)|google/i;
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The first of the month the date is in, and the first of the next and previous months. */
export const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;
const nextMonth = (iso: string) => { const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`; };
const prevMonth = (iso: string) => { const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)); return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`; };
const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
const sentence = (s: string) => { const t = s.trim().replace(/\s+/g, " "); return t && !/[.!?]$/.test(t) ? `${t}.` : t; };

/** A fixed but month-dependent pick of n from a list, so each month shows a different few. */
function rotate<T>(xs: T[], n: number, seed: string): T[] {
  if (xs.length <= n) return xs;
  const start = hash(seed) % xs.length;
  return [...xs.slice(start), ...xs.slice(0, start)].slice(0, n);
}

// ---------------------------------------------------------------- deals
const DEAL_GROUPS: { key: string; title: string; interests: string[]; types: string[]; cap: number }[] = [
  { key: "set-menus", title: "Set menus and lunch deals", interests: ["food-markets"], types: ["set-menu", "day-deal", "meal-deal", "price-hook"], cap: 5 },
  { key: "pre-theatre", title: "Before a show", interests: ["theatre"], types: ["pre-theatre"], cap: 4 },
  { key: "family", title: "Kids eat free", interests: ["family"], types: ["kids-eat-free"], cap: 4 },
  { key: "drinks", title: "Happy hours and bottomless", interests: ["nightlife"], types: ["happy-hour", "bottomless"], cap: 4 },
  { key: "money-off", title: "Two-for-one and money off", interests: ["free"], types: ["two-for-one", "percent-off", "discount-group", "byo"], cap: 4 },
];

function dealItem(d: any): EditionItem {
  const where = branchNote(d);
  const offer = String(d.offer).trim().replace(/\.$/, "");
  const price = String(d.price ?? "").trim();
  const when = [String(d.days ?? "").trim(), String(d.times ?? "").trim()].filter(Boolean)
    .map((s, i) => (i && /^[A-Z][a-z]+(\s|$)/.test(s) && !/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(", ");
  const cond0 = String(d.conditions ?? "");
  const endDay = d.ends_on ? Number(String(d.ends_on).slice(8)) : 0, endMon = d.ends_on ? MONTHS[Number(String(d.ends_on).slice(5, 7)) - 1].slice(0, 3) : "";
  const saysEnd = d.ends_on && new RegExp(`\\b${endDay}\\s*${endMon}`, "i").test(`${when} ${cond0}`);
  const ends = d.ends_on && !saysEnd ? ` Ends ${dayMonth(String(d.ends_on))}.` : "";
  const cond = String(d.conditions ?? "").trim();
  const showPrice = price && !/^free$/i.test(price) && !offer.includes(price.split(/[ /]/)[0]);
  // Brackets inside brackets read badly, so a price goes in its own sentence when either half already has some.
  const ownSentence = showPrice && /\(/.test(offer + price);
  const text = [
    `${offer}${showPrice && !ownSentence ? ` (${price})` : ""}.`,
    ownSentence ? sentence(price) : "",
    when ? sentence(when.charAt(0).toUpperCase() + when.slice(1)) : "",
    cond && cond.length <= 140 ? sentence(cond) : "",
  ].filter(Boolean).join(" ") + ends;
  // A bold name alone doesn't look like a link, so each deal says where it goes.
  const url = String(d.article_url || d.source_url);
  const linkLabel = d.article_url ? "See it in our guide" : detailsAt(url);
  return { title: `${d.place_name}${where}`, url, linkLabel, text };
}

/** "London deals for January: Dishoom, Bancone and 18 more" */
function dealSubject(sections: EditionSection[], month: string): string {
  const names = [...new Set(sections.flatMap((s) => s.items.map((i) => i.title.replace(/\s*\(.*$/, ""))))];
  const two = names.filter((n) => n.length <= 22).slice(0, 2);
  return two.length < 2 ? `London deals for ${month}` : `London deals for ${month}: ${two.join(", ")} and ${names.length - 2} more`;
}

export async function buildDeals(query: Query, today: string): Promise<Edition> {
  const first = monthStart(today), end = addDays(nextMonth(today), -1);
  const rows = await query(
    `select d.id, d.place_name, d.type, d.offer, d.price, d.days, d.times, d.conditions, d.branches, d.source_url,
            to_char(d.ends_on, 'YYYY-MM-DD') as ends_on,
            (select a.url from place_articles a where a.place_id = p.id and not a.draft and a.kind = 'entry'
               and a.article_slug !~ 'hotel|where-to-stay|aparthotel' order by a.updated_at desc limit 1) as article_url
       from deals d join places p on p.id = d.place_id
      where p.status = 'open' and p.recommended and d.offer is not null and d.source_url ~ '^https?://'
        and (d.ends_on is null or d.ends_on >= $1::date) and (d.starts_on is null or d.starts_on <= $2::date)
        and d.last_checked >= $1::date - 60
      order by d.place_name, d.id`,
    [today, end],
  );
  const clean = rows.filter((d) => !WORKING_NOTE.test(`${d.offer} ${d.days ?? ""} ${d.times ?? ""} ${d.conditions ?? ""}`));
  const used = new Set<string>();
  const sections: EditionSection[] = [];

  // Deals with an end date this month go first: they are the reason to open the email now.
  const ending = clean.filter((d) => d.ends_on && d.ends_on <= end).sort((a, b) => a.ends_on.localeCompare(b.ends_on)).slice(0, 6);
  if (ending.length) {
    for (const d of ending) used.add(String(d.place_name));
    sections.push({ key: "ending", title: `Ending in ${monthName(first)}`, interests: ["food-markets"], items: ending.map(dealItem) });
  }
  for (const g of DEAL_GROUPS) {
    const pool = clean.filter((d) => g.types.includes(String(d.type)) && !used.has(String(d.place_name)));
    // One deal per place in a section.
    const byPlace = [...new Map(pool.map((d) => [String(d.place_name), d])).values()];
    const picked = rotate(byPlace, g.cap, `${first}-${g.key}`);
    if (!picked.length) continue;
    for (const d of picked) used.add(String(d.place_name));
    sections.push({ key: g.key, title: g.title, interests: g.interests, items: picked.map(dealItem) });
  }
  const n = sections.reduce((t, s) => t + s.items.length, 0);
  sections.push({ key: "links", title: "", interests: [], items: [], more: { text: "Search every London deal", url: `${SITE}/articles/london-deals/` } });
  return {
    kind: "deals", weekOf: first,
    subject: dealSubject(sections, monthName(first)),
    intro: n
      ? `${n} deals at London restaurants and bars we recommend${ending.length ? `, starting with the ${ending.length} that end in ${monthName(first)}` : ""}.`
      : "We have no new deals to send this month. The London deals page keeps the full list.",
    sections,
  };
}

// ---------------------------------------------------------------- new guides
const CAT_ORDER = ["Things to do", "Food and drink", "Day trips", "London areas", "Stay", "Plan your trip", "Getting around London"];

export async function buildGuides(query: Query, today: string): Promise<Edition> {
  // Drafted early in a month, about the month before.
  const thisMonth = monthStart(today), from = prevMonth(thisMonth);
  const rows = await query(
    `select slug, title, category, url, description, to_char(published_at, 'YYYY-MM-DD') as published_at
       from articles where not draft and published_at >= $1::date and published_at < $2::date
      order by published_at desc, slug`,
    [from, thisMonth],
  );
  const CAP = 15;
  const shown = rows.slice(0, CAP);
  const cats = [...new Set(shown.map((r) => String(r.category || "More guides")))]
    .sort((a, b) => (CAT_ORDER.indexOf(a) + 1 || 99) - (CAT_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const INTEREST: Record<string, string[]> = { "Food and drink": ["food-markets"], "Things to do": ["museums", "art", "theatre", "family"], "Day trips": ["day-trips"] };
  const sections: EditionSection[] = cats.map((c) => ({
    key: c.toLowerCase().replace(/[^a-z]+/g, "-"), title: c, interests: INTEREST[c] ?? [],
    items: shown.filter((r) => String(r.category || "More guides") === c).map((r) => ({
      title: String(r.title),
      url: String(r.url ?? `${SITE}/articles/${r.slug}/`),
      text: r.description && !WORKING_NOTE.test(String(r.description)) ? sentence(String(r.description)) : "",
    })),
  }));
  const more = rows.length - shown.length;
  sections.push({ key: "links", title: "", interests: [], items: [], more: { text: more > 0 ? `See the ${more} others from ${monthName(from)}` : "See all our guides", url: `${SITE}/guides/` } });
  return {
    kind: "new-guides", weekOf: thisMonth,
    subject: rows.length ? `New on London Travel Geek in ${monthName(from)}` : `London Travel Geek: ${monthName(from)}`,
    intro: rows.length
      ? `We published ${rows.length} ${rows.length === 1 ? "guide" : "guides"} in ${monthName(from)}. ${more > 0 ? `Here are the ${shown.length} newest.` : "Here they are, newest first."}`
      : `We published no new guides in ${monthName(from)}.`,
    sections,
  };
}
