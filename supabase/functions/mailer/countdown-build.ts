// The three pre-trip countdown emails, built as pure functions of a stored trip plus live data. Nothing here sends:
// countdown.ts (the route) and scripts/mailer/preview.mjs both call buildCountdown(). No Deno imports, so Node can load it.
//
//   countdown-30  "What to book now"   30 days out   plan's bookNow list with booking-open dates recomputed from today,
//                                                    restaurant booking windows near the plan, Ceremony of the Keys,
//                                                    hotels if asked for, tours
//   countdown-7   "Your week in London" 7 days out  recommended events that overlap the trip and match the interests,
//                                                    pre-theatre set menus, closures that hit the plan
//   countdown-1   "Tomorrow"            day before   weather, planned tube closures, strikes (only if TfL states one), day 1
//
// A source that fails is left out without a word. A kind with nothing to say returns null and is not sent.
import type { Plan, PlanDay, Slot } from "../_shared/itinerary/types.ts";
import { areaSlug, prettyArea } from "../_shared/itinerary/engine.ts";
import windowsFile from "../_shared/mail/booking-windows.json" with { type: "json" };
import { addDays, dateRange, dayMonth, diffDays, eachDay, longDate, parseISO, pgArray, MONTHS } from "../_shared/mail/dates.ts";
import { closedReason, firstWorkingDay } from "../_shared/mail/closures.ts";
import { SITE, button, callout, esc, h2, h3, landing, linker, p, shell, small, textShell, textUrl, ul } from "../_shared/mail/layout.ts";
import type { Mail } from "../_shared/mail/layout.ts";

export type Kind = "countdown-30" | "countdown-7" | "countdown-1";
export const KINDS: Kind[] = ["countdown-1", "countdown-7", "countdown-30"];   // the most urgent first, when the run cap bites

// deno-lint-ignore no-explicit-any
export type Query = (sql: string, params?: unknown[]) => Promise<any[]>;
export type FetchJson = (url: string) => Promise<any | null>;

export interface TripRow {
  trip_id: number | string;
  public_id: string;
  arrive: string;            // YYYY-MM-DD
  depart: string;            // YYYY-MM-DD
  answers: any;              // TripAnswers as stored
  plan: Plan;
  booked_on?: string;        // London date the trip was created
  subscriber_id?: number;
  email?: string;
  unsubscribe_token?: string;
}
export interface Deps { query: Query; fetchJson: FetchJson; today: string; unsubscribeUrl: string }

/** Which days-out each email covers. The window gives a missed cron run a few days' grace; the booked-early rule means a
 *  trip planned inside the window never gets an email for a point it had already passed. */
export const WINDOWS: Record<Kind, { min: number; max: number; bookedAtLeast: number }> = {
  "countdown-30": { min: 25, max: 30, bookedAtLeast: 30 },
  "countdown-7": { min: 4, max: 7, bookedAtLeast: 7 },
  "countdown-1": { min: 1, max: 1, bookedAtLeast: 1 },
};

/** Confirmed subscribers on the countdown list, with a dated trip and a stored plan, arriving min..max days from `today`.
 *  Pass today, min, max as $1, $2, $3. Dates come back as text. */
export const ELIGIBLE_SQL = `
select t.id as trip_id, t.public_id, t.arrive::text as arrive, t.depart::text as depart, t.answers, t.plan,
       (t.created_at at time zone 'Europe/London')::date::text as booked_on,
       s.id as subscriber_id, s.email, s.unsubscribe_token
  from trips t join subscribers s on s.id = t.subscriber_id
 where s.status = 'confirmed' and 'countdown' = any(s.lists)
   and t.arrive is not null and t.plan is not null
   and t.arrive >= $1::date + $2::int and t.arrive <= $1::date + $3::int
 order by t.arrive, t.id`;

export async function selectEligible(query: Query, kind: Kind, today: string): Promise<TripRow[]> {
  const w = WINDOWS[kind];
  const rows = await query(ELIGIBLE_SQL, [today, w.min, w.max]);
  return rows
    .map((r) => ({ ...r, depart: r.depart ?? r.arrive }) as TripRow)
    .filter((r) => r.plan?.days?.length && (!r.booked_on || diffDays(r.booked_on, r.arrive) >= w.bookedAtLeast));
}

// ---------------------------------------------------------------- small helpers

const expandInterests = (xs: unknown): string[] =>
  [...new Set((Array.isArray(xs) ? xs : []).flatMap((i: string) => (i === "film-harry-potter" ? ["film", "harry-potter"] : [i])))];

const niceArea = (a: string) => (/^[a-z0-9-]+$/.test(a) ? prettyArea(a) : a);
const lowerFirst = (s: string) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const stripDot = (s: string) => String(s ?? "").trim().replace(/\.$/, "");
const norm = (s: string) => String(s).toLowerCase().replace(/&/g, "and").replace(/\bthe\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const oneList = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const daysWord = (n: number) => (n === 1 ? "1 day" : `${n} days`);
const BANNED = /hidden gem|best-kept secret|must-visit|a real treat|corpus|needs verifying|unconfirmed|confirm before publishing|\bgoogle\b/i;

/** One line of an email in both formats. */
interface Line { html: string; text: string }
const planUrl = (t: TripRow) => `${SITE}/my-trip/?id=${t.public_id}`;
const allSlots = (plan: Plan): { slot: Slot; day: PlanDay }[] => plan.days.flatMap((day) => day.slots.map((slot) => ({ slot, day })));
const tripDates = (t: TripRow) => eachDay(t.arrive, t.depart);

/** Sections are collected as html and text together, so the two parts of the email cannot drift. */
class Doc {
  html: string[] = [];
  text: string[] = [];
  campaign: string;
  link: ReturnType<typeof linker>;
  constructor(campaign: string) { this.campaign = campaign; this.link = linker(campaign); }
  /** [html link, text link] for the same target. */
  a(url: string, label: string): Line { return { html: this.link(url, label), text: `${label} (${textUrl(url, this.campaign)})` }; }
  para(html: string, text: string) { this.html.push(p(html)); this.text.push(text, ""); }
  cta(url: string, label: string) { this.html.push(button(url, label, this.campaign)); this.text.push(`${label}: ${textUrl(url, this.campaign)}`, ""); }
  heading(t: string) { this.html.push(h2(t)); this.text.push(t.toUpperCase()); }
  sub(t: string) { this.html.push(h3(t)); this.text.push(t); }
  note(html: string, text: string) { this.html.push(small(html)); this.text.push(text, ""); }
  list(items: Line[]) {
    if (!items.length) return;
    this.html.push(ul(items.map((i) => i.html)));
    for (const i of items) this.text.push(`- ${i.text}`);
    this.text.push("");
  }
  box(heading: string, items: Line[], tone: "amber" | "blue" | "red" = "amber") {
    if (!items.length) return;
    this.html.push(callout(heading, ul(items.map((i) => i.html)), tone));
    this.text.push(heading.toUpperCase());
    for (const i of items) this.text.push(`- ${i.text}`);
    this.text.push("");
  }
  get empty() { return this.html.length === 0; }
}

function finish(doc: Doc, o: { title: string; subject: string; preheader: string; unsubscribeUrl: string; affiliate: boolean }): Mail {
  const html = shell({ title: o.title, preheader: o.preheader, body: doc.html.join("\n"), unsubscribeUrl: o.unsubscribeUrl, affiliate: o.affiliate });
  const text = textShell({ title: o.title, lines: doc.text, unsubscribeUrl: o.unsubscribeUrl, affiliate: o.affiliate });
  if (BANNED.test(html)) throw new Error(`banned wording in ${o.subject}`);
  return { subject: o.subject.slice(0, 120), html, text, preheader: o.preheader };
}

// ---------------------------------------------------------------- countdown-30: what to book now

type BookingWindow = { kind?: string; days?: number | string; opens?: string };

/** When a hard-to-book restaurant opens its tables, worked out from today. Same wording as the itinerary engine. */
function bookingWhyNow(w: BookingWindow | null, req: string, iso: string | null, today: string, meal: string): string | null {
  if (!w || typeof w !== "object" || /no bookings|walk-ins only|virtual queue|can't book|cannot book/i.test(req)) return null;
  if (meal === "dinner" && /after 6pm|after 6 pm/i.test(req)) return null;
  const opens = stripDot(String(w.opens ?? ""));
  if (!opens) return null;
  const lower = lowerFirst(opens);
  if (w.kind === "rolling" && Number(w.days) > 0 && iso) {
    const open = addDays(iso, -Number(w.days));
    if (open <= today) return `Bookings open ${lower}, so a table for ${longDate(iso)} is already bookable: book now.`;
    return `Bookings open ${lower}, so book on ${longDate(open)} for ${longDate(iso)}.`;
  }
  return `Bookings open ${lower}.${iso ? ` Your meal is on ${longDate(iso)}.` : ""}`;
}

/** The Ceremony of the Keys at the Tower: a whole month goes on release at 13:00 on the first working day of the month
 *  before; if that is a Friday it moves to the Monday (london-itineraries-by-days-and-interests). One line per month of the trip. */
function ceremonyLines(t: TripRow, today: string, doc: Doc): Line[] {
  const url = "https://www.hrp.org.uk/tower-of-london/whats-on/ceremony-of-the-keys/";
  const months = [...new Set(tripDates(t).map((d) => d.slice(0, 7)))];
  const out: Line[] = [];
  for (const ym of months) {
    const [y, m] = ym.split("-").map(Number);
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    let release = firstWorkingDay(py, pm);
    if (parseISO(release) && new Date(`${release}T12:00:00Z`).getUTCDay() === 5) release = addDays(release, 3);
    const mname = MONTHS[m - 1];
    const link = doc.a(url, "Ceremony of the Keys");
    const common = "Pay what you choose from £10 to £50, up to six tickets, non-refundable. Book it for the middle of your trip, not the night you land.";
    if (release > today) {
      const when = `13:00 UK time on ${longDate(release)}`;
      out.push({ html: `${link.html}, the Tower of London's nightly lock-up: ${mname} tickets go on release at ${esc(when)}, in ${esc(daysWord(diffDays(today, release)))}. ${esc(common)}`, text: `${link.text}, the Tower of London's nightly lock-up: ${mname} tickets go on release at ${when}, in ${daysWord(diffDays(today, release))}. ${common}` });
    } else {
      out.push({ html: `${link.html}, the Tower of London's nightly lock-up: ${mname} tickets are on release now, and Historic Royal Palaces says the month becomes fully booked very quickly. ${esc(common)}`, text: `${link.text}, the Tower of London's nightly lock-up: ${mname} tickets are on release now, and Historic Royal Palaces says the month becomes fully booked very quickly. ${common}` });
    }
  }
  return out;
}

async function build30(t: TripRow, d: Deps): Promise<Mail | null> {
  const kind: Kind = "countdown-30";
  const { today, query } = d;
  const plan = t.plan, ans = t.answers ?? {};
  const interests = expandInterests(ans.interests);
  const doc = new Doc(kind);
  let affiliate = false;
  const daysOut = diffDays(today, t.arrive);

  doc.para(
    `Your London trip starts on ${esc(longDate(t.arrive))}, ${esc(daysWord(daysOut))} from now. These are the bookings worth making first.`,
    `Your London trip starts on ${longDate(t.arrive)}, ${daysWord(daysOut)} from now. These are the bookings worth making first.`,
  );
  doc.cta(planUrl(t), "Open your plan");

  // 1. The plan's book-now list, restaurants recomputed from today.
  const slots = allSlots(plan);
  const foodSlugs = [...new Set(slots.filter((x) => x.slot.kind === "food").map((x) => x.slot.slug))];
  const windows = new Map<string, { bw: BookingWindow | null; req: string }>();
  if (foodSlugs.length) {
    try {
      for (const r of await query("select slug, attributes->'bookingWindow' as bw, attributes->>'Booking Requirements' as req from places where slug = any($1::text[])", [pgArray(foodSlugs)])) {
        windows.set(r.slug, { bw: typeof r.bw === "string" ? JSON.parse(r.bw) : r.bw, req: r.req ?? "" });
      }
    } catch { /* keep the plan's own wording */ }
  }
  const book: Line[] = [];
  const seenTitles = new Set<string>();
  for (const b of plan.bookNow ?? []) {
    const hit = slots.find((x) => x.slot.title === b.title);
    let why = b.why;
    if (hit?.slot.kind === "food") {
      const w = windows.get(hit.slot.slug);
      const fresh = w ? bookingWhyNow(w.bw, w.req, hit.day.date, today, hit.slot.slot) : null;
      if (fresh) why = fresh;
    }
    seenTitles.add(norm(b.title));
    const l = doc.a(b.url, b.title);
    book.push({ html: `${l.html}: ${esc(why)}`, text: `${l.text}: ${why}` });
    if (/getyourguide|anrdoezrs/.test(b.url)) affiliate = true;
  }
  if (book.length) { doc.heading("Book these first."); doc.list(book); }

  // 2. Restaurant booking windows near the plan, for readers who ticked food.
  if (interests.includes("food-markets")) {
    const planAreas = new Set<string>([...plan.days.flatMap((x) => x.areas), ans.stay?.area ?? ""].filter(Boolean).map(areaSlug));
    const entries = [...(windowsFile as any).rolling, ...(windowsFile as any).release.filter((r: any) => !/20\d\d/.test(String(r.opens)))]
      .filter((e: any) => !seenTitles.has(norm(e.name)));
    const ids = entries.map((e: any) => e.id).filter((x: unknown) => typeof x === "number");
    const placeArea = new Map<string, string>();
    if (ids.length) {
      try { for (const r of await query("select id::text as id, area from places where id = any($1::bigint[])", [`{${ids.join(",")}}`])) placeArea.set(r.id, r.area ?? ""); } catch { /* fall back to the file's area text */ }
    }
    const near = (e: any) => {
      const tokens = [placeArea.get(String(e.id)) ?? "", ...String(e.area ?? "").replace(/ and branches/i, "").split(/,| and /)].filter(Boolean).map(areaSlug);
      return tokens.some((s) => planAreas.has(s));
    };
    const picked = entries.filter(near).map((e: any) => {
      const open = e.days ? addDays(t.arrive, -Number(e.days)) : null;
      const isOpen = open != null && open <= today;
      return { e, open, isOpen };
    }).sort((x: any, y: any) => Number(y.isOpen) - Number(x.isOpen) || (x.e.days ?? 0) - (y.e.days ?? 0)).slice(0, 5);
    const lines: Line[] = [];
    for (const { e, open, isOpen } of picked) {
      const guide = e.article ? `${SITE}/articles/${e.article}/` : e.source;
      const l = doc.a(guide, e.name);
      const book2 = doc.a(e.source, /sevenrooms|reserv|book/i.test(e.source) ? "booking page" : "venue's site");
      const when = open
        ? (isOpen ? `Tables for ${longDate(t.arrive)} are bookable now.` : `Tables for ${longDate(t.arrive)} open on ${longDate(open)}.`)
        : "";
      const note = e.note && !/20\d\d/.test(e.note) ? ` ${stripDot(e.note)}.` : "";
      const opens = `${stripDot(String(e.opens))}`;
      const area = e.area ? ` (${e.area})` : "";
      lines.push({
        html: `${l.html}${esc(area)}: books ${esc(lowerFirst(opens))}. ${esc(when)}${esc(note)} ${book2.html}`,
        text: `${l.text}${area}: books ${lowerFirst(opens)}. ${when}${note} ${book2.text}`.replace(/\s+/g, " "),
      });
    }
    if (lines.length) {
      doc.heading("Tables that open early.");
      doc.note("Tables open one day at a time, so each later night of your trip opens a day after the one before.", "Tables open one day at a time, so each later night of your trip opens a day after the one before.");
      doc.list(lines);
    }
  }

  // 3. Ceremony of the Keys.
  if (interests.includes("history-royalty")) {
    const lines = ceremonyLines(t, today, doc);
    if (lines.length) { doc.heading("Tower of London at night."); doc.list(lines); }
  }

  // 4. Hotels, when the reader asked for suggestions.
  if (ans.stay?.kind === "suggest" && plan.hotels?.length) {
    const items = plan.hotels.map((h) => {
      const l = doc.a(h.url, landing(h.url) === "Hotels.com" ? "Hotels.com" : "Hotel website");
      if (landing(h.url) === "Hotels.com") affiliate = true;
      return { html: `<strong>${esc(h.name)}</strong>, ${esc(h.area)}: ${esc(h.priceNote)}. ${l.html}`, text: `${h.name}, ${h.area}: ${h.priceNote}. ${l.text}` };
    });
    doc.heading("Where to stay.");
    doc.list(items);
  }

  // 5. Tours the plan already found for your days.
  const tours = new Map<string, Line>();
  for (const { slot, day } of slots) {
    if (!slot.tour || !/partner_id=WWP7I0R/.test(slot.tour.url) || tours.has(slot.tour.url)) continue;
    const l = doc.a(slot.tour.url, slot.tour.title);
    const when = day.date ? ` on ${longDate(day.date)}` : "";
    tours.set(slot.tour.url, { html: `${l.html} (GetYourGuide), for ${esc(slot.title)}${esc(when)}`, text: `${l.text} (GetYourGuide), for ${slot.title}${when}` });
    affiliate = true;
  }
  if (tours.size) { doc.heading("Tours you can book now."); doc.list([...tours.values()].slice(0, 4)); }

  if (!book.length && doc.html.length <= 2) return null;
  const range = dateRange(t.arrive, t.depart);
  return finish(doc, {
    title: "What to book now for your London trip",
    subject: `What to book now: London, ${range}`,
    preheader: `${daysWord(daysOut)} to go. The bookings to make first for ${range}.`,
    unsubscribeUrl: d.unsubscribeUrl, affiliate,
  });
}

// ---------------------------------------------------------------- countdown-7: your week in London

// Event type to the interests it serves: the itinerary engine's eventInterests (not exported there), copied.
function eventInterests(e: any): string[] {
  const t = String(e.type), n = String(e.name).toLowerCase();
  const out = new Set<string>();
  if (t === "exhibition" || t === "installation") { out.add("art"); out.add("museums"); }
  if (t === "sport" || t === "sporting-event") out.add("sport");
  if (t === "seasonal") { out.add("food-markets"); out.add("shopping"); out.add("family"); }
  if (t === "festival") { out.add("nightlife"); out.add("food-markets"); }
  if (t === "concert" || t === "immersive-theatre" || t === "dining-experience") { out.add("nightlife"); out.add("theatre"); }
  if (t === "secret-cinema") { out.add("film"); out.add("nightlife"); }
  if (t === "film") out.add("film");
  if (t === "ceremony") out.add("history-royalty");
  if (/harry potter|wizard/.test(n)) out.add("harry-potter");
  if (/christmas|winter wonderland|ice rink|skate/.test(n)) out.add("family");
  return [...out];
}
const EVENT_WORD: Record<string, string> = {
  exhibition: "Exhibition", installation: "Installation", sport: "Match", "sporting-event": "Match", seasonal: "Seasonal event",
  film: "Screening", festival: "Festival", concert: "Concert", ceremony: "Ceremony", "immersive-theatre": "Immersive show",
  "secret-cinema": "Film event", "dining-experience": "Dining event",
};

const WEST_END = new Set(["covent-garden", "soho", "piccadilly", "chinatown", "trafalgar-square", "leicester-square", "strand", "st-jamess",
  "mayfair", "victoria", "fitzrovia", "bloomsbury", "holborn", "aldwych", "waterloo", "south-bank", "westminster", "st-james-s", "st-james"]);

async function build7(t: TripRow, d: Deps): Promise<Mail | null> {
  const kind: Kind = "countdown-7";
  const { today, query } = d;
  const plan = t.plan, ans = t.answers ?? {};
  const interests = expandInterests(ans.interests);
  const doc = new Doc(kind);
  const days = tripDates(t);
  const daysOut = diffDays(today, t.arrive);
  const wantsScreenings = (ans.subs?.film ?? []).includes("screenings");

  doc.para(
    `Your London trip starts on ${esc(longDate(t.arrive))}${t.depart !== t.arrive ? ` and ends on ${esc(longDate(t.depart))}` : ""}. Here is what is on while you are here.`,
    `Your London trip starts on ${longDate(t.arrive)}${t.depart !== t.arrive ? ` and ends on ${longDate(t.depart)}` : ""}. Here is what is on while you are here.`,
  );
  doc.cta(planUrl(t), "Open your plan");
  const baseLen = doc.html.length;

  // Events: recommended, dated, overlapping the trip, matching what was ticked.
  let events: any[] = [];
  try {
    events = await query(
      `select e.id, e.name, e.type, e.venue_name, e.starts_on::text as starts_on, e.ends_on::text as ends_on, e.url, e.attributes, p.area as place_area
         from events e left join places p on p.id = e.place_id
        where ((e.recommended and e.type <> 'exhibition-convention')${wantsScreenings ? " or e.type = 'film'" : ""})
          and coalesce(e.ends_on, e.starts_on) >= $1::date and (e.starts_on is null or e.starts_on <= $2::date)
        order by e.starts_on nulls first, e.id`, [t.arrive, t.depart]);
  } catch { events = []; }
  const want = new Set(interests);
  const matched = events.filter((e) => {
    const ints = eventInterests(e);
    if (!ints.length) return false;
    if (e.type === "film" && !wantsScreenings) return false;
    return want.size === 0 || ints.some((i) => want.has(i));
  });
  const eventLine = (e: any, onDate: boolean): Line => {
    const a = e.attributes ?? {};
    const guide = a.guide || a["Area Guide"];
    const url = guide ? `${SITE}/articles/${guide}/` : (e.url || `${SITE}/whats-on/`);
    const l = doc.a(url, e.name);
    const bits: string[] = [];
    bits.push(`${EVENT_WORD[e.type] ?? "Event"}${e.venue_name ? ` at ${e.venue_name}` : ""}`);
    if (onDate && e.starts_on) bits.push(`on ${longDate(e.starts_on)}`);
    else if (e.ends_on && e.starts_on !== e.ends_on) bits.push(`on until ${dayMonth(e.ends_on)} ${parseISO(e.ends_on)!.y}`);
    const price = String(a["Price Per Person"] ?? "");
    if (/free/i.test(price) && !/check/i.test(price)) bits.push("free entry");
    else if (/£/.test(price) && !/check/i.test(price)) bits.push(lowerFirst(price));
    if (/^(required|recommended)$/i.test(String(a["Booking Required"] ?? ""))) bits.push("book ahead");
    const style = String(a.Style ?? "").trim();
    const tail = style && style.length <= 90 && !BANNED.test(style) && !(bits.includes("free entry") && /free/i.test(style)) ? ` ${stripDot(style)}.` : "";
    const line = `${bits.join("; ")}.${tail}`;
    return { html: `${l.html}. ${esc(line)}`, text: `${l.text}. ${line}` };
  };
  const dated = matched.filter((e) => e.starts_on && e.starts_on >= t.arrive && (!e.ends_on || diffDays(e.starts_on, e.ends_on) <= 1));
  const running = matched.filter((e) => !dated.includes(e));
  if (dated.length) { doc.heading("On a set date."); doc.list(dated.slice(0, 6).map((e) => eventLine(e, true))); }
  if (running.length) { doc.heading("On throughout your stay."); doc.list(running.slice(0, 6).map((e) => eventLine(e, false))); }

  // Theatre: pre-theatre set menus in the West End, and where to find cheap seats.
  if (interests.includes("theatre")) {
    let deals: any[] = [];
    try {
      deals = await query(
        `select d.id, d.place_name, d.offer, d.price, d.days, d.times, p.slug, p.area, p.website,
                (select a.url from place_articles a where a.place_id = p.id and not a.draft and a.kind = 'entry'
                    and a.article_slug !~ 'hotel|where-to-stay|aparthotel' order by a.updated_at desc limit 1) as article_url
           from deals d join places p on p.id = d.place_id left join place_rankings r on r.place_id = p.id
          where d.type = 'pre-theatre' and p.status = 'open' and d.price is not null and d.price <> ''
            and (d.ends_on is null or d.ends_on >= $1::date) and (d.starts_on is null or d.starts_on <= $2::date)
          order by r.score desc nulls last, d.id limit 60`, [t.arrive, t.depart]);
    } catch { deals = []; }
    const seenPlace = new Set<string>();
    const lines: Line[] = deals
      .filter((x) => x.area && WEST_END.has(areaSlug(x.area)) && (x.article_url || x.website) && !seenPlace.has(x.slug) && seenPlace.add(x.slug))
      .slice(0, 4)
      .map((x) => {
        const l = doc.a(x.article_url || x.website, x.place_name);
        const when = [x.days, x.times].filter(Boolean).join(", ");
        const offer = stripDot(String(x.offer ?? ""));
        const price = stripDot(String(x.price));
        const text = `${x.area}. ${offer}${offer.includes(price) ? "" : `, ${price}`}${when ? ` (${when})` : ""}.`;
        return { html: `${l.html}. ${esc(text)}`, text: `${l.text}. ${text}` };
      });
    const guide = doc.a(`${SITE}/articles/london-theatre-guide/`, "our theatre guide");
    const tips = {
      html: `The official TKTS booth is on the south side of Leicester Square, open Monday to Saturday 10.30am to 6pm and Sunday 11am to 4pm. More in ${guide.html}.`,
      text: `The official TKTS booth is on the south side of Leicester Square, open Monday to Saturday 10.30am to 6pm and Sunday 11am to 4pm. More in ${guide.text}.`,
    };
    doc.heading("Theatre.");
    if (lines.length) { doc.sub("Pre-theatre set menus"); doc.list(lines); }
    doc.para(tips.html, tips.text);
  }

  // Closures: the plan's sights, checked against today's rows for the day each is planned.
  const sightSlugs = [...new Set(allSlots(plan).filter((x) => x.slot.kind === "attraction" || x.slot.kind === "walk").map((x) => x.slot.slug))];
  if (sightSlugs.length) {
    let rows: any[] = [];
    try {
      rows = await query("select slug, name, kind, free, indoor, hours, closed_days, closed_dates, seasonal from attractions where slug = any($1::text[])", [pgArray(sightSlugs)]);
    } catch { rows = []; }
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    const lines: Line[] = [];
    for (const { slot, day } of allSlots(plan)) {
      const a = bySlug.get(slot.slug);
      if (!a || !day.date) continue;
      const why = closedReason(a, day.date);
      if (!why) continue;
      const l = doc.a(slot.url, slot.title);
      lines.push({ html: `${l.html} is ${esc(why)}, and day ${day.n} of your plan (${esc(longDate(day.date))}) has it. Move it to another day.`, text: `${l.text} is ${why}, and day ${day.n} of your plan (${longDate(day.date)}) has it. Move it to another day.` });
    }
    if (lines.length) { doc.heading("Check before you go."); doc.list(lines); }
  }

  if (doc.html.length === baseLen) return null;   // nothing to say this week
  const range = dateRange(t.arrive, t.depart);
  return finish(doc, {
    title: "Your week in London",
    subject: `Your week in London: what is on, ${range}`,
    preheader: `${daysWord(daysOut)} to go. Events, theatre and closures for ${range}.`,
    unsubscribeUrl: d.unsubscribeUrl, affiliate: false,
  });
}

// ---------------------------------------------------------------- countdown-1: tomorrow

const WMO: Record<number, string> = {
  0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "freezing fog",
  51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 56: "freezing drizzle", 57: "heavy freezing drizzle",
  61: "light rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "heavy freezing rain",
  71: "light snow", 73: "snow", 75: "heavy snow", 77: "snow grains", 80: "light showers", 81: "showers", 82: "heavy showers",
  85: "light snow showers", 86: "heavy snow showers", 95: "thunderstorms", 96: "thunderstorms with hail", 99: "thunderstorms with heavy hail",
};
const RAIN_LIKELY = 50;   // percent chance of rain at which a day counts as wet

const TFL_LINES = "bakerloo,central,circle,district,hammersmith-city,jubilee,metropolitan,northern,piccadilly,victoria,waterloo-city,elizabeth,dlr,liberty,lioness,mildmay,suffragette,weaver,windrush";
const LINE_NAME: Record<string, string> = {
  "hammersmith-city": "Hammersmith & City", "waterloo-city": "Waterloo & City", elizabeth: "Elizabeth line", dlr: "DLR",
  liberty: "Liberty line", lioness: "Lioness line", mildmay: "Mildmay line", suffragette: "Suffragette line", weaver: "Weaver line", windrush: "Windrush line",
};
const lineName = (id: string, name: string) => LINE_NAME[id] ?? `${name} line`;
const londonDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date(iso));

/** "CENTRAL LINE: Sunday 13 December, ..." to "Sunday 13 December, ...", cut to whole sentences within 260 characters. A month name in the
 *  text that disagrees with TfL's own validity dates is corrected to the dates' month. */
function tflText(reason: string, periods: any[] = []): string {
  const r = String(reason ?? "").replace(/^[A-Z0-9 &'\-/]+ (LINE|RAILWAY|SERVICE)S?:\s*/, "").replace(/\s+/g, " ").trim();
  const sentences = r.match(/[^.]+\.(\s|$)/g) ?? [r];
  let out = "";
  for (const x of sentences.slice(0, 2)) { if ((out + x).trim().length > 260) break; out += x; }
  if (!out) out = (sentences[0] ?? r).slice(0, 260).replace(/[,;:]?\s+\S*$/, "");
  out = out.trim();
  const months = [...new Set(periods.flatMap((v) => [londonDate(v.fromDate), londonDate(v.toDate)]).map((x) => MONTHS[Number(x.slice(5, 7)) - 1]))];
  if (months.length === 1) out = out.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g, months[0]);
  return out;
}

async function build1(t: TripRow, d: Deps): Promise<Mail | null> {
  const kind: Kind = "countdown-1";
  const { query, fetchJson } = d;
  const plan = t.plan;
  const doc = new Doc(kind);
  const days = tripDates(t);
  const first = plan.days[0];

  doc.para(
    `Your London trip starts tomorrow, ${esc(longDate(t.arrive))}.`,
    `Your London trip starts tomorrow, ${longDate(t.arrive)}.`,
  );
  doc.cta(planUrl(t), "Open your plan");

  // Weather: Open-Meteo, free, no key. Left out when the source does not answer.
  const wx = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=51.5074&longitude=-0.1278&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FLondon&start_date=${days[0]}&end_date=${days[days.length - 1]}`);
  const forecast = new Map<string, { code: number; hi: number; lo: number; rain: number | null }>();
  if (wx?.daily?.time?.length) {
    wx.daily.time.forEach((day: string, i: number) => {
      const hi = wx.daily.temperature_2m_max?.[i], lo = wx.daily.temperature_2m_min?.[i];
      if (typeof hi === "number" && typeof lo === "number") {
        forecast.set(day, { code: Number(wx.daily.weather_code?.[i]), hi: Math.round(hi), lo: Math.round(lo), rain: wx.daily.precipitation_probability_max?.[i] ?? null });
      }
    });
  }
  if (forecast.size) {
    doc.heading("Weather.");
    const lines: Line[] = [];
    const wet: PlanDay[] = [];
    for (const day of days) {
      const f = forecast.get(day);
      if (!f) continue;
      const sky = WMO[f.code] ?? "";
      const rain = f.rain == null ? "" : f.rain >= RAIN_LIKELY ? `, rain likely (${f.rain}% chance)` : f.rain >= 30 ? `, rain possible (${f.rain}% chance)` : "";
      const s = `${longDate(day)}: ${sky ? `${sky}, ` : ""}high ${f.hi}°C, low ${f.lo}°C${rain}.`;
      lines.push({ html: esc(s), text: s });
      if (f.rain != null && f.rain >= RAIN_LIKELY) { const pd = plan.days.find((x) => x.date === day); if (pd) wet.push(pd); }
    }
    doc.list(lines);
    const swaps: Line[] = [];
    for (const pd of wet) {
      if (!pd.rainSwap) continue;
      const l = doc.a(pd.rainSwap.url, pd.rainSwap.title);
      swaps.push({ html: `${esc(longDate(pd.date!))}, if it rains: ${l.html} ${esc(pd.rainSwap.text)}`, text: `${longDate(pd.date!)}, if it rains: ${l.text} ${pd.rainSwap.text}` });
    }
    doc.list(swaps);
  }

  // TfL: planned work that falls on the trip days, then strikes only if TfL's own status text says so.
  const tfl = await fetchJson(`https://api.tfl.gov.uk/Line/${TFL_LINES}/Status/${days[0]}/to/${days[days.length - 1]}`);
  if (Array.isArray(tfl)) {
    // Stations the plan's sights sit at, to tell which closures touch the plan.
    const sightSlugs = [...new Set(allSlots(plan).filter((x) => x.slot.kind === "attraction" || x.slot.kind === "walk").map((x) => x.slot.slug))];
    let stations: string[] = [];
    if (sightSlugs.length) {
      try {
        stations = (await query("select distinct station from attractions where slug = any($1::text[]) and station is not null", [pgArray(sightSlugs)]))
          .map((r) => String(r.station).toLowerCase().replace(/\(.*?\)/g, "").replace(/\bstation\b/g, "").trim()).filter((s) => s.length >= 4);
      } catch { stations = []; }
    }
    const planned: { id: string; name: string; text: string; touches: boolean }[] = [];
    const strikes: { name: string; text: string }[] = [];
    for (const line of tfl) {
      for (const s of line.lineStatuses ?? []) {
        const reason = String(s.reason ?? "");
        const periods: any[] = s.validityPeriods ?? [];
        const overlaps = periods.length === 0 || periods.some((v) => {
          const a = londonDate(v.fromDate), b = londonDate(v.toDate);
          return a <= days[days.length - 1] && b >= days[0];
        });
        if (!overlaps || s.statusSeverity === 10) continue;
        if (/\b(strike|industrial action)\b/i.test(`${reason} ${s.disruption?.description ?? ""}`)) {
          strikes.push({ name: lineName(line.id, line.name), text: tflText(reason, periods) });
          continue;
        }
        if (s.disruption?.category !== "PlannedWork") continue;
        const text = tflText(reason, periods);
        const low = text.toLowerCase();
        planned.push({ id: line.id, name: lineName(line.id, line.name), text, touches: stations.length === 0 || stations.some((st) => low.includes(st)) });
      }
    }
    const touching = planned.filter((x) => x.touches);
    const elsewhere = [...new Set(planned.filter((x) => !x.touches).map((x) => x.name))];
    if (touching.length || elsewhere.length) {
      doc.heading("Tube, Elizabeth line, DLR and Overground.");
      const seen = new Set<string>();
      const lines: Line[] = [];
      for (const x of touching) {
        const txt = x.text;
        const key = `${x.name}|${txt}`;
        if (!txt || seen.has(key)) continue;
        seen.add(key);
        lines.push({ html: `<strong>${esc(x.name)}.</strong> ${esc(txt)}`, text: `${x.name}. ${txt}` });
      }
      doc.list(lines.slice(0, 8));
      const status = doc.a("https://tfl.gov.uk/tube-dlr-overground/status/", "TfL's status page");
      const more = elsewhere.length ? `Planned work elsewhere: ${oneList(elsewhere)}. ` : "";
      doc.note(`${esc(more)}Check ${status.html} before you leave.`, `${more}Check ${status.text} before you leave.`);
    }
    if (strikes.length) {
      doc.box("Strike action.", strikes.slice(0, 3).map((x) => ({ html: `<strong>${esc(x.name)}.</strong> ${esc(x.text)}`, text: `${x.name}. ${x.text}` })), "red");
    }
  }

  // Day 1 of the plan, so the email is useful even when the weather and tube data are quiet.
  if (first && first.slots.length) {
    doc.heading(`Tomorrow: day 1${first.areas.length ? `, ${oneList(first.areas)}` : ""}.`);
    const LABEL: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", lunch: "Lunch", dinner: "Dinner" };
    doc.list(first.slots.map((s) => {
      const l = doc.a(s.url, s.title);
      return { html: `${esc(LABEL[s.slot] ?? s.slot)}: ${l.html}${s.area ? ` (${esc(niceArea(s.area))})` : ""}`, text: `${LABEL[s.slot] ?? s.slot}: ${l.text}${s.area ? ` (${niceArea(s.area)})` : ""}` };
    }));
  }

  if (doc.html.length <= 2) return null;
  return finish(doc, {
    title: "Tomorrow in London",
    subject: `Tomorrow in London: ${longDate(t.arrive)}`,
    preheader: `Your trip starts tomorrow. Weather, tube closures and your first day.`,
    unsubscribeUrl: d.unsubscribeUrl, affiliate: false,
  });
}

// ---------------------------------------------------------------- entry point

/** Builds one countdown email for a stored trip, or null when there is nothing to say. Never throws for a failed source. */
export async function buildCountdown(kind: Kind, trip: TripRow, deps: Deps): Promise<Mail | null> {
  if (kind === "countdown-30") return await build30(trip, deps);
  if (kind === "countdown-7") return await build7(trip, deps);
  return await build1(trip, deps);
}
