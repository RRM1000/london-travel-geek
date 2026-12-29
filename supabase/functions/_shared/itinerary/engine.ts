// The itinerary engine. Templates and rules over our own data: no AI, no network.
// buildPlan(answers, data, today?) is deterministic: the same inputs give the same plan.
import type { Interest, Plan, PlanDay, PlannerData, SavedPick, Slot, TripAnswers } from "./types.ts";
import { CAMDEN_LOCK, GREENWICH, PIERS, TRAVEL, WALK_END, WATER_WALKS, canalBoat, eveningCruise, greenwichBoat, riverBus, travelTips } from "./travel.ts";
import { byName, guideOf, kindOf } from "./wishlist.ts";

const SITE = "https://www.londontravelgeek.co.uk";
const GYG_PARTNER = "WWP7I0R";
const CENTRE = { lat: 51.5074, lng: -0.1278 };
const DAY_TRIP_KM = 22;          // further than this from Charing Cross is a day out, not a slot
const MAX_DAYS = 7;

// ---------------------------------------------------------------- small helpers

type Pt = { lat: number; lng: number };
const rad = (d: number) => (d * Math.PI) / 180;
export function km(a: Pt, b: Pt): number {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const hasPt = (x: any): x is Pt & Record<string, any> => x && typeof x.lat === "number" && typeof x.lng === "number" && Number.isFinite(x.lat) && Number.isFinite(x.lng);
function centroid(pts: Pt[]): Pt | null {
  const p = pts.filter(hasPt);
  if (!p.length) return null;
  return { lat: p.reduce((s, x) => s + x.lat, 0) / p.length, lng: p.reduce((s, x) => s + x.lng, 0) / p.length };
}

const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WD_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthNum = (s: string): number => {
  const k = s.toLowerCase().slice(0, 3);
  const i = MONTHS.findIndex((m) => m.toLowerCase().startsWith(k));
  return i < 0 ? 0 : i + 1;
};
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => y * 10000 + m * 100 + d;
function parseISO(s?: string | null): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}
const isoNum = (iso: string) => { const p = parseISO(iso)!; return ymd(p.y, p.m, p.d); };
function addDays(iso: string, n: number): string {
  const p = parseISO(iso)!;
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
function weekdayOf(iso: string): number {
  const p = parseISO(iso)!;
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}
function diffDays(a: string, b: string): number {
  const pa = parseISO(a)!, pb = parseISO(b)!;
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
const dayMonth = (iso: string) => { const p = parseISO(iso)!; return `${p.d} ${MONTHS[p.m - 1]}`; };
const longDate = (iso: string) => `${WD_FULL[weekdayOf(iso)]} ${dayMonth(iso)}`;
function dateRange(a: string, b: string): string {
  const pa = parseISO(a)!, pb = parseISO(b)!;
  if (a === b) return `${dayMonth(a)} ${pa.y}`;
  if (pa.y === pb.y && pa.m === pb.m) return `${pa.d} to ${pb.d} ${MONTHS[pb.m - 1]} ${pb.y}`;
  if (pa.y === pb.y) return `${dayMonth(a)} to ${dayMonth(b)} ${pb.y}`;
  return `${dayMonth(a)} ${pa.y} to ${dayMonth(b)} ${pb.y}`;
}
const NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven"];

// England and Wales bank holidays that fall in the window the dataset covers.
const BANK_HOLIDAYS = new Set([
  20261225, 20261228, 20270101, 20270326, 20270329, 20270503, 20270531, 20270830, 20271227, 20271228,
]);
const GOOD_FRIDAYS = new Set([20270326, 20280414]);
function isRemembranceSunday(n: number): boolean {
  const y = Math.floor(n / 10000);
  if (Math.floor((n % 10000) / 100) !== 11) return false;
  const first = new Date(Date.UTC(y, 10, 1)).getUTCDay();
  const secondSunday = 1 + ((7 - first) % 7) + 7;
  return n % 100 === secondSunday;
}

/** Does one free-text closure ("24-26 December", "bank holidays", "throughout January") cover this date?
 *  null means the text could not be read; the caller then ignores it. */
function closedSpec(specRaw: string, iso: string): boolean | null {
  const s = specRaw.toLowerCase().trim();
  const n = isoNum(iso);
  const p = parseISO(iso)!;
  if (/christmas and new year/.test(s)) {
    return BANK_HOLIDAYS.has(n) && ((p.m === 12 && p.d >= 24) || (p.m === 1 && p.d <= 2));
  }
  if (/bank holiday/.test(s)) return BANK_HOLIDAYS.has(n);
  if (/remembrance/.test(s)) return isRemembranceSunday(n);
  if (/easter friday|good friday/.test(s)) return GOOD_FRIDAYS.has(n);
  if (/marathon/.test(s)) return false;
  const thr = /throughout\s+([a-z]+)/.exec(s);
  if (thr) return monthNum(thr[1]) === p.m;
  const range = /^(\d{1,2})(?:\s+([a-z]+))?(?:\s+(\d{4}))?(?:\s+from\s+[\d:]+)?\s*(?:to|-|–)\s*(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(s);
  const single = /^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\s*$/.exec(s);
  let d1: number, m1: number, y1: number | null, d2: number, m2: number, y2: number | null;
  if (range) {
    d1 = +range[1]; m2 = monthNum(range[5]); m1 = range[2] ? monthNum(range[2]) : m2; y1 = range[3] ? +range[3] : null;
    d2 = +range[4]; y2 = range[6] ? +range[6] : null;
  } else if (single) {
    d1 = d2 = +single[1]; m1 = m2 = monthNum(single[2]); y1 = y2 = single[3] ? +single[3] : null;
  } else return null;
  if (!m1 || !m2) return null;
  for (const y of [p.y - 1, p.y]) {
    const sy = y1 ?? y;
    const ey = y2 ?? (m2 < m1 ? sy + 1 : sy);
    if (n >= ymd(sy, m1, d1) && n <= ymd(ey, m2, d2)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- availability

interface Avail { ok: boolean; check: boolean; why?: string }

function parseHours(h: any, wd: number): { open: number; close: number } | "closed" | null {
  if (!h || typeof h !== "object") return null;
  const v = h[WD[wd]];
  if (v === "closed") return "closed";
  const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  if (!m) return null;
  return { open: +m[1] * 60 + +m[2], close: +m[3] * 60 + +m[4] };
}

const openAccess = (a: any) =>
  !a.hours && !!a.free && a.indoor === "no" && a.booking !== "required" && ["walk", "park", "landmark", "shopping"].includes(a.kind);

function closedWeekdays(a: any): number[] {
  const out = new Set<number>();
  for (const d of a.closed_days ?? []) { const i = WD_FULL.indexOf(d); if (i >= 0) out.add(i); }
  for (let i = 0; i < 7; i++) if (a.hours && a.hours[WD[i]] === "closed") out.add(i);
  return [...out].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7));
}

/** Is this place open on this date? With no date, nothing is assumed: it is ok unless it opens so rarely
 *  or so seasonally that a blind pick would often fail. */
function availability(a: any, iso: string | null): Avail {
  const seasonal: string = String(a.seasonal ?? "").toLowerCase();
  if (seasonal.includes("selected dates")) return { ok: false, check: true, why: "selected dates only" };
  const cw = closedWeekdays(a);
  if (!iso) {
    if (cw.length >= 3) return { ok: false, check: true, why: "opens too few days to pick blind" };
    if (/christmas|winter weekends|listed dates/.test(seasonal)) return { ok: false, check: true };
    const restricted = /open \d|closed throughout|only/.test(seasonal);
    return { ok: true, check: !openAccess(a) || restricted };
  }
  const wd = weekdayOf(iso), n = isoNum(iso), p = parseISO(iso)!;
  const md = iso.slice(5);
  if (md === "12-25") {
    const outdoorFree = !!a.free && a.indoor === "no" && ["park", "walk", "landmark", "garden"].includes(a.kind);
    return outdoorFree ? { ok: true, check: false } : { ok: false, check: false, why: "Christmas Day" };
  }
  if (cw.includes(wd)) return { ok: false, check: false, why: `closed ${WD_FULL[wd]}s` };
  for (const spec of a.closed_dates ?? []) if (closedSpec(String(spec), iso) === true) return { ok: false, check: false, why: "closed that date" };
  let check = false;
  if (seasonal) {
    const range = /open\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\s+to\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(seasonal);
    const thr = /closed throughout\s+([a-z]+)/.exec(seasonal);
    if (range) {
      const m1 = monthNum(range[2]), m2 = monthNum(range[5]);
      const y2 = range[6] ? +range[6] : p.y, y1 = range[3] ? +range[3] : (m1 > m2 ? y2 - 1 : y2);
      if (n < ymd(y1, m1, +range[1]) || n > ymd(y2, m2, +range[4])) return { ok: false, check: false, why: "out of season" };
    } else if (thr) {
      if (monthNum(thr[1]) === p.m) return { ok: false, check: false, why: "closed that month" };
    } else if (/christmas/.test(seasonal)) {
      const inSeason = (p.m === 11 && p.d >= 15) || p.m === 12 || (p.m === 1 && p.d <= 6);
      if (!inSeason) return { ok: false, check: false, why: "out of season" };
    } else if (/winter weekends/.test(seasonal)) {
      if (!(wd === 0 || wd === 6) || !(p.m >= 10 || p.m <= 3)) return { ok: false, check: false, why: "out of season" };
      check = true;
    } else if (/listed dates/.test(seasonal)) {
      if (wd !== 0) return { ok: false, check: false, why: "listed dates only" };
      check = true;
    }
  }
  const h = parseHours(a.hours, wd);
  if (h === "closed") return { ok: false, check: false, why: `closed ${WD_FULL[wd]}s` };
  if (!h && !openAccess(a)) check = true;
  if (h && !hoursHold(iso)) check = true;
  if (md === "12-24" || md === "12-26" || md === "01-01") check = true;
  return { ok: true, check };
}

// Hours were read for January 2027; winter hours hold from November to the clocks changing in late March.
const hoursHold = (iso: string | null) => !!iso && iso >= "2026-11-01" && iso <= "2027-03-26";
const clock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
function hoursFact(a: any, iso: string | null): string | undefined {
  if (!iso || !hoursHold(iso) || ["12-24", "12-25", "12-26", "01-01"].includes(iso.slice(5))) return undefined;
  const h = parseHours(a.hours, weekdayOf(iso));
  return h && h !== "closed" ? `open ${clock(h.open)} to ${clock(h.close)}` : undefined;
}

/** Closing time in minutes for the weekday, or null when unknown. */
function closeMinutes(a: any, iso: string | null): number | null {
  if (!iso) return null;
  const h = parseHours(a.hours, weekdayOf(iso));
  return h && h !== "closed" ? h.close : null;
}

// ---------------------------------------------------------------- vocabulary

const AREA_NAMES: Record<string, string> = {
  "kings-cross": "King's Cross", "st-johns-wood": "St John's Wood", "south-bank": "South Bank",
  "city-of-london": "the City", "canary-wharf": "Canary Wharf", "notting-hill": "Notting Hill",
  "covent-garden": "Covent Garden", "south-kensington": "South Kensington", "earls-court": "Earl's Court",
  "hampton-court": "Hampton Court", "isle-of-dogs": "the Isle of Dogs", "stratford-upon-avon": "Stratford-upon-Avon",
  "herne-hill": "Herne Hill", "west-brompton": "West Brompton", "forest-hill": "Forest Hill",
  "crystal-palace": "Crystal Palace", "alexandra-palace": "Alexandra Palace", "marble-arch": "Marble Arch",
  "bethnal-green": "Bethnal Green", "waltham-cross": "Waltham Cross", "hyde-park": "Hyde Park",
  "salisbury-plain": "Salisbury Plain", "stratford": "Stratford",
};
export function areaSlug(s: string): string {
  return String(s ?? "").toLowerCase().replace(/^other:/, "").replace(/-area-guide$/, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
export function prettyArea(slug: string): string {
  const s = areaSlug(slug);
  if (AREA_NAMES[s]) return AREA_NAMES[s];
  return s.split("-").map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
}

const INTEREST_LABEL: Record<string, string> = {
  museums: "museums", art: "art", science: "science", "history-royalty": "history and royalty", theatre: "theatre",
  "food-markets": "food and markets", nightlife: "nightlife", shopping: "shopping", "parks-walks": "parks and walks",
  "day-trips": "day trips", film: "film", "harry-potter": "Harry Potter", sport: "sport", views: "views", free: "free things", family: "family days out",
};
const BAND_RANK: Record<string, number> = { "£": 1, "££": 2, "£££": 3, "££££": 4 };
const KIND_WORD: Record<string, string> = {
  museum: "museum", gallery: "gallery", church: "church", palace: "palace", castle: "castle", garden: "garden",
  park: "park", market: "market", zoo: "zoo", viewpoint: "viewpoint", walk: "walk", aquarium: "aquarium",
};

// ---------------------------------------------------------------- normalised candidates

interface Cand {
  slug: string; title: string; kind: "attraction" | "walk" | "event" | "food";
  areaSlug: string; area: string; lat: number; lng: number;
  minutes: number; free: boolean; price: number | null; interests: Set<string>;
  headline: boolean; firstTimer: boolean; children: Record<string, string> | null;
  timed: boolean; booking: string; bookAhead: boolean; indoor: string;
  raw: any; shop?: string[]; isEvent: boolean; ev?: any; dayTrip: boolean; url: string; score: number; note?: string;
  fixedDate?: string; eveningOnly?: boolean;
  end: Pt;              // where you come out: different from lat/lng only for a walk
  saved?: SavedPick;    // the item on the reader's saved list that this is
}

const guideUrl = (slug: string) => `${SITE}/articles/${slug}/`;
// The notes column mixes reader-facing facts with working notes, so only one plain pattern is used.
const lastEntryOf = (note: any): string | null => {
  for (const part of String(note ?? "").split(" | ")) {
    const m = /^Last (entry|admission) (?:at )?(\d{1,2}:\d{2})\.?$/i.exec(part.trim());
    if (m) return `last ${m[1].toLowerCase()} ${m[2]}`;
  }
  return null;
};

function attractionCand(a: any): Cand | null {
  if (!hasPt(a)) return null;
  const booking = a.booking ?? "none";
  const timed = a.timed_entry === true;
  const tags = new Set<string>((a.interests ?? []).map(String));
  if (a.kind === "shopping") tags.add("shopping");
  if (tags.has("film-harry-potter")) { tags.add("film"); tags.add("harry-potter"); }
  const fromCentre = km(CENTRE, a);
  return {
    slug: a.slug, title: a.name, kind: a.kind === "walk" ? "walk" : "attraction",
    areaSlug: areaSlug(a.area), area: prettyArea(a.area), lat: a.lat, lng: a.lng,
    minutes: a.visit_minutes ?? 90, free: !!a.free, price: a.adult_price_gbp ?? null, interests: tags,
    headline: !!a.headline, firstTimer: tags.has("first-timer"), children: a.children ?? null,
    timed, booking, bookAhead: timed || booking === "required" || booking === "recommended",
    indoor: a.indoor ?? "mixed", raw: a, shop: Array.isArray(a.shop_tags) ? a.shop_tags.map(String) : [], isEvent: false, dayTrip: fromCentre > DAY_TRIP_KM,
    url: a.guide ? guideUrl(a.guide) : (a.operator_url ?? SITE + "/"), score: 0, note: lastEntryOf(a.notes) ?? undefined,
    end: WALK_END[a.slug] ?? { lat: a.lat, lng: a.lng },
  };
}

// Event type -> the interests it serves. Exhibitions are matched to a sight at the same venue where one exists.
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
const normName = (s: string) => String(s).toLowerCase().replace(/&/g, "and").replace(/\bthe\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
function eventGuide(e: any): string | null {
  const a = e.attributes ?? {};
  const g = a.guide || a["Area Guide"];
  return g ? String(g) : null;
}
function eventMinutes(e: any): number {
  const d = String(e.attributes?.["Typical Duration"] ?? "").toLowerCase();
  if (/half a day|half-day/.test(d)) return 240;
  const h = /(\d+(?:\.\d+)?)\s*(?:to|-)?\s*\d*\s*hour/.exec(d);
  if (h) return Math.round(+h[1] * 60);
  if (/an hour|1 hour/.test(d)) return 60;
  return e.type === "sport" || e.type === "sporting-event" || e.type === "concert" ? 180 : 90;
}

// ---------------------------------------------------------------- scoring

function bandOf(a: TripAnswers) { return a.children === "none" ? null : a.children; }

// ---------------------------------------------------------------- sub-options
// Sub-options only add weight. Each is served by data we hold; the rest are dropped (see the report).
const SUB_SLUGS: Record<string, string[]> = {
  "sport:football": ["emirates-stadium-tour", "stamford-bridge-stadium-tour", "craven-cottage-stadium-tour", "tottenham-hotspur-stadium-tour", "london-stadium-tour", "wembley-stadium-tour"],
  "sport:rugby": ["twickenham-stadium-tour-and-world-rugby-museum"],
  "sport:tennis": ["wimbledon-lawn-tennis-museum"],
  "shopping:vintage": ["brick-lane-vintage-market"],
  "shopping:antiques": ["camden-passage", "london-silver-vaults"],
  "film:studio-tours": ["warner-bros-studio-tour-london"],
  "day-trips:castles-palaces": ["blenheim-palace", "hever-castle", "leeds-castle", "warwick-castle", "windsor-castle"],
  "day-trips:cities": ["oxford", "cambridge", "bath", "canterbury", "stratford-upon-avon", "liverpool-beatles"],
  "day-trips:coast": ["brighton-and-the-seven-sisters", "whitstable"],
  "day-trips:theme-parks": ["chessington-world-of-adventures", "legoland-windsor", "paultons-park", "thorpe-park"],
  "day-trips:film": ["warner-bros-studio-tour-london"],
  "art:old-masters": ["national-gallery", "wallace-collection", "dulwich-picture-gallery", "courtauld-gallery", "kenwood-house", "queens-house-greenwich", "royal-academy-of-arts"],
  "art:modern": ["tate-modern", "saatchi-gallery", "serpentine-galleries", "whitechapel-gallery", "south-london-gallery", "moco-museum-london", "design-museum", "photographers-gallery"],
  "art:british": ["tate-britain", "national-portrait-gallery", "guildhall-art-gallery-roman-amphitheatre", "leighton-house", "sir-john-soanes-museum"],
  "art:street-art": ["banksy-walk-london", "leake-street-arches", "shoreditch-spitalfields-walk"],
  "history-royalty:palaces": ["buckingham-palace-state-rooms", "kensington-palace", "hampton-court-palace", "tower-of-london", "eltham-palace", "ham-house", "old-royal-naval-college", "windsor-castle", "changing-of-the-guard", "ceremony-of-the-keys", "household-cavalry-museum", "blenheim-palace"],
  "history-royalty:military": ["churchill-war-rooms", "imperial-war-museum-london", "hms-belfast", "national-maritime-museum", "household-cavalry-museum", "cutty-sark", "bletchley-park", "royal-hospital-chelsea"],
  "history-royalty:churches": ["westminster-abbey", "st-pauls-cathedral", "southwark-cathedral", "westminster-cathedral", "st-dunstan-in-the-east", "christ-church-spitalfields", "all-hallows-by-the-tower", "st-stephen-walbrook", "st-mary-le-bow", "brompton-oratory"],
  "history-royalty:ancient": ["british-museum", "london-mithraeum", "guildhall-art-gallery-roman-amphitheatre", "london-museum", "roman-baths-bath", "stonehenge"],
  "history-royalty:literary": ["dickens-museum", "keats-house", "carlyles-house", "sherlock-holmes-museum", "shakespeares-globe", "british-library", "stratford-upon-avon"],
  "parks-walks:gardens": ["kew-gardens", "chelsea-physic-garden", "barbican-conservatory", "isabella-plantation", "crossrail-place-roof-garden", "st-dunstan-in-the-east", "the-garden-at-120"],
  "parks-walks:water": ["regents-canal-towpath", "little-venice", "kings-cross-camden-canal-walk", "south-bank-walk", "wapping-to-canary-wharf-walk", "canary-wharf-to-greenwich-walk", "london-waterbus", "st-katharine-docks"],
  "parks-walks:swimming": ["brockwell-lido", "london-fields-lido", "parliament-hill-lido", "tooting-bec-lido", "hampstead-heath-bathing-ponds"],
  "views:free": ["sky-garden", "the-garden-at-120", "horizon-22", "the-lookout-8-bishopsgate", "primrose-hill", "parliament-hill", "king-henrys-mound", "alexandra-palace", "one-new-change", "oxo-tower-viewing-gallery", "greenwich-park"],
  "views:paid": ["the-view-from-the-shard", "london-eye", "arcelormittal-orbit", "lift-109-battersea-power-station", "the-monument", "tower-bridge-exhibition", "up-at-the-o2", "ifs-cloud-cable-car", "the-dare-skywalk"],
};
const SHOW_GENRE: Record<string, string> = { musicals: "Musical", plays: "Play", comedy: "Entertainment", dance: "Dance" };
const SHOW_WORD: Record<string, string> = { Musical: "musical", Play: "play", Entertainment: "show", Dance: "dance show" };
const SPORT_EVENT_RE: Record<string, RegExp> = {
  football: /football|fa cup|carabao|premier league|\b(arsenal|chelsea|spurs|tottenham|west ham|fulham|crystal palace|brentford|millwall)\b/i,
  rugby: /rugby|six nations|saracens|harlequins|twickenham/i,
  tennis: /tennis|wimbledon|queen's|davis cup/i,
  cricket: /cricket|test match|ashes|t20|\bodi\b|lord's|oval/i,
};
const subsOf = (ans: TripAnswers, k: string): string[] => ((ans.subs ?? {}) as Record<string, string[]>)[k] ?? [];
function subBoost(c: Cand, ans: TripAnswers): number {
  let b = 0;
  const has = (k: Interest) => ans.interests.includes(k);
  if (has("museums")) for (const sub of subsOf(ans, "museums")) {
    if (sub === "art" && c.interests.has("art")) b += 1.5;
    if (sub === "science" && c.interests.has("science")) b += 1.5;
    if (sub === "history" && c.interests.has("history-royalty")) b += 1.5;
  }
  if (has("sport")) for (const sub of subsOf(ans, "sport")) {
    if (SUB_SLUGS["sport:" + sub]?.includes(c.slug)) b += 3;
    if (c.isEvent && SPORT_EVENT_RE[sub]?.test(c.title + " " + (c.ev?.venue_name ?? ""))) b += 3;
  }
  if (has("shopping")) for (const sub of subsOf(ans, "shopping")) {
    if (sub === "markets" && c.raw?.kind === "market") b += 2;
    if (c.shop?.includes(sub)) b += 3;
    if (SUB_SLUGS["shopping:" + sub]?.includes(c.slug)) b += 3;
  }
  if (has("food-markets") && subsOf(ans, "food-markets").includes("markets") && c.raw?.kind === "market") b += 2;
  if (has("day-trips")) for (const sub of subsOf(ans, "day-trips")) {
    if (SUB_SLUGS["day-trips:" + sub]?.includes(c.slug)) b += 3;
  }
  for (const k of ["art", "history-royalty", "parks-walks", "views"] as Interest[]) {
    if (!has(k)) continue;
    for (const sub of subsOf(ans, k)) if (SUB_SLUGS[k + ":" + sub]?.includes(c.slug)) b += 3;
  }
  if (has("parks-walks")) for (const sub of subsOf(ans, "parks-walks")) {
    if (sub === "big-parks" && BIG_PARKS.has(c.slug)) b += 3;
    if (sub === "walks" && c.kind === "walk") b += 3;
  }
  if (has("film")) for (const sub of subsOf(ans, "film")) {
    if (sub === "filming-locations" && c.interests.has("film") && c.raw?.kind !== "tour") b += 2;
    if (SUB_SLUGS["film:" + sub]?.includes(c.slug)) b += 3;
  }
  return b;
}

// Starts at 9.30pm, so never a daytime stop. Its tickets go on sale the month before and sell out quickly, so it
// is only offered to somebody who saved it or whose trip is far enough off to buy them.
const AFTER_DARK = new Set(["ceremony-of-the-keys"]);
const KEYS_NOTE = "the locking of the gates, 9.30pm to 10.05pm; tickets are online only, from £10, and go on sale on the first working day of the month before";
const BIG_PARKS = new Set(["kew-gardens", "richmond-park", "hampstead-heath", "hyde-park", "regents-park", "green-park", "st-jamess-park", "kensington-gardens", "greenwich-park", "battersea-park"]);
const EASY_WALKS = new Set(["hampstead-heath-primrose-hill-walk", "regents-park-marylebone-walk", "kings-cross-camden-canal-walk", "regents-canal-towpath"]);

// With no interests ticked the plan is a general one: spread across these groups rather than one type.
const GROUPS: Record<string, string> = {
  museum: "museum", gallery: "museum", aquarium: "museum", zoo: "family", shopping: "market",
  landmark: "landmark", viewpoint: "landmark", church: "landmark", palace: "landmark", castle: "landmark", experience: "landmark", tour: "landmark", sport: "landmark",
  market: "market", park: "outdoors", garden: "outdoors", walk: "outdoors",
};
const groupOf = (c: Cand) => GROUPS[c.raw?.kind] ?? "landmark";

function scoreCand(c: Cand, ans: TripAnswers): number {
  let s = 0;
  const wanted = ans.interests;
  const hit = (i: Interest) => (i === "free" ? c.free : i === "day-trips" ? c.dayTrip : c.interests.has(i));
  const hits = wanted.filter(hit).length;
  if (hits > 0) s += 3 + (hits - 1) * 1.2;
  // Top-priority interests weigh more.
  if (!c.dayTrip && (ans.loves ?? []).some((i) => wanted.includes(i) && hit(i))) s += 2.5;
  else if (wanted.length > 0) s -= 1.5;
  // First visit: the big sights matter. Repeat visit: they are the places they have already been.
  if (ans.firstVisit) { if (c.headline) s += 3.5; if (c.firstTimer) s += 1.5; }
  else { if (c.headline) s -= 3; if (c.firstTimer) s -= 1; }
  // Budget.
  const price = c.free ? 0 : c.price;
  if (ans.budget === "shoestring") {
    if (c.free) s += 2.5;
    else if (price == null) s -= 0.5;
    else if (price <= 10) s += 0.5;
    else if (price <= 25) s -= 1.5;
    else s -= 3.5;
  } else if (ans.budget === "mid") {
    if (price != null && price > 40) s -= 1;
  } else if (price != null && price > 15) s += 0.5;
  // Children.
  const band = bandOf(ans);
  if (band) {
    const v = c.children?.[band];
    if (v === "good") s += 2; else if (v === "ok") s += 0.5; else if (v === "poor") s -= 3.5;
    if (c.interests.has("family")) s += 1.5;
    if (c.minutes > 240) s -= 1;
  } else if (c.interests.has("family") && !wanted.includes("family")) s -= 1.5;
  if (wanted.includes("parks-walks") && BIG_PARKS.has(c.slug)) s += 1.5;
  if (c.slug === "harry-potter-filming-locations-walk" && wanted.includes("harry-potter")) s += 2;
  s += subBoost(c, ans);
  if (c.kind === "walk" && ans.children === "under5") {
    if (EASY_WALKS.has(c.slug)) s += 2;
    if (c.minutes > 180) s -= 2;
  }
  if (ans.travel?.includes("walk") && c.kind === "walk") s += 2.5;
  if (ans.travel?.includes("boat")) {
    if (WATER_WALKS.has(c.slug)) s += 2;
    else if (pierBy(c, 0.5)) s += 0.8;
  }
  // They saved it: it goes in before anything we would pick.
  if (c.saved) s += 20;
  // A dated event is only available now, but only when it matches what they asked for.
  if (c.isEvent) s += hits > 0 ? 1.5 : -3;
  return s;
}

// ---------------------------------------------------------------- getting around

/** The river bus pier a short walk from here, if there is one. */
function pierBy(p: Pt, within = 0.8): typeof PIERS[number] | null {
  const near = PIERS.map((x) => ({ x, d: km(x, p) })).sort((a, b) => a.d - b.d)[0];
  return near.d <= within ? near.x : null;
}
/** The river bus ride from one stop to the next, when both are by a pier and it is too far to walk. */
function hop(a: Cand, b: Cand): Slot | null {
  const from = pierBy(a.end), to = pierBy(b);
  return from && to && from !== to && km(from, to) > 1.4 ? riverBus(from, to) : null;
}
/** How far apart two stops are, from whichever end of a walk is nearer. */
const apart = (a: Cand, b: Cand) => Math.min(km(a, b), km(a.end, b), km(b.end, a));

// ---------------------------------------------------------------- day construction

type Pick = { c: Cand; av: Avail };

const GENERIC = new Set(["walk", "market", "the", "and", "to", "of", "museum", "gallery", "park", "guide", "london", "tour", "royal", "national", "st", "palace", "castle", "gardens", "garden", "old", "new"]);
const tokensOf = (slug: string) => new Set(slug.split("-").filter((t) => t.length > 2 && !GENERIC.has(t)));
function overlaps(a: Cand, b: Cand): boolean {
  if (a.slug.includes(b.slug) || b.slug.includes(a.slug)) return true;
  if (a.kind !== "walk" && b.kind !== "walk") return false;
  const ta = tokensOf(a.slug);
  for (const t of tokensOf(b.slug)) if (ta.has(t)) return true;
  return false;
}

/** Availability for a candidate: events run in a date window, sights follow their hours. */
function availC(c: Cand, iso: string | null): Avail {
  if (!c.isEvent) return availability(c.raw, iso);
  if (!iso) return { ok: false, check: true, why: "no dates" };
  const e = c.ev, start = e.starts_on ?? null, end = e.ends_on ?? e.starts_on;
  return { ok: (!start || start <= iso) && !!end && end >= iso, check: true };
}

// Rough start times for the first, second and third daytime item, and how long they need before closing.
const SLOT_START = [10 * 60, 14 * 60, 16 * 60];
const SLOT_MAX = [180, 180, 90];
function canSlot(c: Cand, iso: string | null, k: number): boolean {
  if (k > 0 && c.minutes >= 420) return false;
  const h = iso ? parseHours(c.raw?.hours, weekdayOf(iso)) : null;
  if (!h || h === "closed") return true;
  const start = Math.max(SLOT_START[Math.min(k, 2)], h.open);
  return h.close - start >= Math.min(c.minutes, SLOT_MAX[Math.min(k, 2)]) * 0.85;
}

/** Order picks into morning / afternoon slots, or null when the opening hours make it impossible. */
function arrange(picks: Pick[], iso: string | null): Pick[] | null {
  const n = picks.length;
  if (n <= 1) return picks.every((p) => canSlot(p.c, iso, 0)) ? picks : null;
  const idx = picks.map((_, i) => i);
  const perms: number[][] = [];
  const rec = (rest: number[], acc: number[]) => {
    if (!rest.length) { perms.push(acc); return; }
    for (const r of rest) rec(rest.filter((x) => x !== r), [...acc, r]);
  };
  rec(idx, []);
  let best: number[] | null = null, bestCost = Infinity;
  for (const p of perms) {
    let ok = true;
    for (let k = 0; k < p.length; k++) if (!canSlot(picks[p[k]].c, iso, k)) { ok = false; break; }
    if (!ok) continue;
    // Timed or booked sights first; then walk the day as a chain so nobody doubles back.
    let cost = 0;
    for (let k = 0; k < p.length; k++) cost += (picks[p[k]].c.bookAhead ? 0 : 1) * (p.length - k) * 0.4;
    for (let k = 1; k < p.length; k++) cost += km(picks[p[k - 1]].c.end, picks[p[k]].c) * 0.5;
    if (cost < bestCost) { bestCost = cost; best = p; }
  }
  return best ? best.map((i) => picks[i]) : null;
}

// ---------------------------------------------------------------- text

function hoursText(min: number): string {
  if (min < 45) return "about half an hour";
  if (min < 80) return "about an hour";
  if (min < 105) return "about 90 minutes";
  if (min >= 420) return "most of a day";
  const h = Math.round(min / 30) / 2;
  const whole = Math.floor(h);
  const word = NUM_WORDS[whole] ?? String(whole);
  return h % 1 ? `about ${word} and a half hours` : `about ${word} hours`;
}
const money = (n: number) => (Number.isInteger(n) ? `£${n}` : `£${n.toFixed(2)}`);

const EVENING_TYPES = new Set(["sport", "sporting-event", "concert", "immersive-theatre", "secret-cinema", "dining-experience", "film"]);
const MATCH_TYPES = new Set(["sport", "sporting-event", "concert"]);
const SHOP_PHRASE: Record<string, string> = {
  "high-street": "high-street shops", luxury: "luxury shopping", "department-stores": "department stores", vintage: "vintage shops",
  malls: "a shopping centre", antiques: "antiques", specialist: "specialist shops",
};
function shopPhrase(tags: string[], area: string): string | null {
  const ph = tags.map((t) => SHOP_PHRASE[t]).filter(Boolean);
  if (!ph.length) return null;
  const text = listWords(ph);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} in ${area}.`;
}
const EVENT_WORD: Record<string, string> = {
  exhibition: "Exhibition", installation: "Installation", sport: "Match", "sporting-event": "Match", seasonal: "Seasonal event",
  film: "Screening", festival: "Festival", concert: "Concert", ceremony: "Ceremony", "immersive-theatre": "Immersive show",
  "secret-cinema": "Film event", "dining-experience": "Dining event",
};

function slotText(c: Cand, o: { check: boolean; undatedClosed: string; exNote?: string; childFit?: string; hours?: string; undated?: boolean; station?: boolean }): string {
  const lead: string[] = [];
  const kindWord = KIND_WORD[c.raw?.kind];
  const nameLc = c.title.toLowerCase();
  const shopLead = c.raw?.kind === "shopping" ? shopPhrase(c.shop ?? [], c.area) : null;
  if (shopLead) {
    lead.push(shopLead);
  } else if (c.isEvent) {
    const e = c.ev;
    lead.push(`${EVENT_WORD[e.type] ?? "Event"}${e.venue_name ? ` at ${e.venue_name}` : ""}.`);
  } else if (kindWord && !nameLc.includes(kindWord)) {
    lead.push(`A ${kindWord} in ${c.area}.`);
  }
  const facts: string[] = [];
  if (c.isEvent) {
    const e = c.ev;
    if (e.ends_on && e.starts_on && e.starts_on !== e.ends_on) facts.push(`on until ${dayMonth(e.ends_on)} ${parseISO(e.ends_on)!.y}`);
    else if (e.starts_on) facts.push(`on ${dayMonth(e.starts_on)}`);
  } else {
    facts.push(c.kind === "walk" ? `on foot, ${hoursText(c.minutes)}` : c.free && c.raw?.kind !== "shopping" ? `free entry; allow ${hoursText(c.minutes)}` : `allow ${hoursText(c.minutes)}`);
  }
  if (o.hours) facts.push(o.hours);
  if (c.note) facts.push(c.note);
  if (c.raw?.timed_entry === true) facts.push("book a timed slot");
  else if (c.booking === "required") facts.push("booking is required");
  else if (c.booking === "recommended") facts.push("book ahead");
  else if (c.isEvent && c.bookAhead) facts.push("tickets needed");
  if (!c.free && !c.isEvent && c.price != null && c.price > 0) facts.push(`adults ${money(c.price)}`);
  if (o.childFit) facts.push(o.childFit);
  if (o.station && c.raw?.station) facts.push(`nearest station ${c.raw.station}`);
  if (o.undatedClosed) facts.push(o.undatedClosed);
  if (o.check && !o.undated) facts.push(c.isEvent ? (c.ev.type === "exhibition" || c.ev.type === "installation" || c.ev.type === "seasonal" ? "check opening times before you go" : "check the start time") : "check opening times before you go");
  let f = facts.join("; ");
  f = f.charAt(0).toUpperCase() + f.slice(1) + ".";
  const out = [...lead, f];
  if (o.exNote) out.push(o.exNote);
  return out.join(" ");
}

// ---------------------------------------------------------------- food

function bandFit(band: string | null, budget: TripAnswers["budget"]): number {
  const r = band ? BAND_RANK[band] : 0;
  if (!r) return -0.5;
  if (budget === "shoestring") return [0, 2, 0.5, -2, -4][r];
  if (budget === "mid") return [0, 0.5, 2, 1, -1.5][r];
  return [0, -2, 0, 1.5, 2][r];
}

function pickFood(foods: any[], near: Pt | Pt[], ans: TripAnswers, used: Set<string>, meal: "lunch" | "dinner" | "evening", dayTitles: string[] = [], sightNames: string[] = [], maxKm = 2.5): any | null {
  const anchors = Array.isArray(near) ? near : [near];
  const titles = dayTitles.map(normName);
  const sights = new Set(sightNames);
  let best: any = null, bestScore = -Infinity;
  const fsubs = subsOf(ans, "food-markets");
  const cats = meal === "evening" ? ["bar", "pub"] : ["restaurant", "cafe", "pub", ...(fsubs.includes("street-food") ? ["street_food"] : [])];
  const cuisines = fsubs.filter((x) => x.startsWith("cuisine:")).map((x) => x.slice(8).replace(/-/g, " "));
  const budgetDeals = ans.budget === "shoestring" || ans.children !== "none";
  for (const f of foods) {
    if (used.has(f.id) || !cats.includes(f.category) || !hasPt(f)) continue;
    const fn = normName(f.name);
    if (sights.has(fn) || titles.some((t) => t.includes(fn) || fn.includes(t))) continue;
    if (!(f.article_url || f.website)) continue;
    if (meal !== "evening" && f.category === "pub" && ans.budget === "treat" && !subsOf(ans, "food-markets").includes("pubs")) continue;
    if (ans.children !== "none" && (f.category === "bar" || (f.category === "pub" && meal === "evening"))) continue;
    const d = Math.max(...anchors.map((a) => km(a, f)));
    if (d > maxKm) continue;
    let s = bandFit(f.price_band, ans.budget) - d * 1.2 + Math.min(f.score ?? 0, 60) / 12 + (f.article_url ? 1 : 0);
    if (budgetDeals && f.deals?.length) s += ans.budget === "shoestring" ? 3 : 1;
    if (ans.interests.includes("food-markets") && f.category !== "pub") s += 0.5;
    if (ans.interests.includes("food-markets")) {
      if (cuisines.length) {
        const tags = [f.cuisine, f.subcategory].filter(Boolean).flatMap((x: string) => String(x).split(",")).map((x: string) => x.trim().toLowerCase().replace(/[-_]/g, " "));
        if (cuisines.some((c) => tags.includes(c))) s += 4.5;
      }
      if (fsubs.includes("pubs") && f.category === "pub") s += 3;
      if (fsubs.includes("street-food") && f.category === "street_food") s += 3;
    }
    if (s > bestScore) { bestScore = s; best = f; }
  }
  return best;
}

function dealLine(f: any, ans: TripAnswers, iso: string | null, meal: string): string | null {
  const deals: any[] = f.deals ?? [];
  if (!deals.length) return null;
  const wd = iso ? WD_FULL[weekdayOf(iso)].toLowerCase() : null;
  const pref = ans.children !== "none" && ans.budget !== "shoestring" ? ["kids-eat-free"] : [];
  const order = ["kids-eat-free", "set-menu", "day-deal", "meal-deal", "price-hook", "pre-theatre"].filter((t) => (ans.budget === "shoestring" && !(meal === "lunch" && t === "pre-theatre")) || pref.includes(t) || (meal === "dinner" && t === "pre-theatre"));
  const ranked = deals
    .filter((d) => order.includes(d.type) && d.offer && d.price)
    .filter((d) => { // a day-limited deal must cover the day we are using it
      if (!wd || !d.days) return true;
      const days = String(d.days).toLowerCase();
      if (/daily|every day|all week/.test(days)) return true;
      const short = wd.slice(0, 3);
      if (!/(mon|tue|wed|thu|fri|sat|sun)/.test(days)) return true;
      const range = /(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*(?:-|–|to)\s*(mon|tue|wed|thu|fri|sat|sun)/.exec(days);
      if (range) {
        const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
        const a = names.indexOf(range[1]), b = names.indexOf(range[2]), w = names.indexOf(short);
        return a <= b ? w >= a && w <= b : w >= a || w <= b;
      }
      return days.includes(short);
    })
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  const d = ranked[0];
  if (!d) return null;
  let offer = String(d.offer).replace(/\.$/, "");
  if (offer.length > 60 && offer.includes(":")) offer = offer.split(":")[0];
  const price = String(d.price).replace(/\.$/, "").split(" / ")[0];
  const when = [d.days, d.times].filter(Boolean).join(", ");
  return `${offer}${/^free$/i.test(price) ? "" : `: ${price}`}${when ? ` (${when})` : ""}.`;
}

/** When a hard-to-book restaurant opens its tables, from places.attributes bookingWindow. null when there is nothing to say. */
function bookingWhy(f: any, iso: string | null, today: string, meal: string): string | null {
  const w = f.booking_window;
  const req = String(f.booking_req ?? "");
  if (!w || typeof w !== "object" || /no bookings|walk-ins only|virtual queue|can't book|cannot book/i.test(req)) return null;
  if (meal === "dinner" && /after 6pm|after 6 pm/i.test(req)) return null;
  const opens = String(w.opens ?? "").replace(/\.$/, "");
  if (!opens) return null;
  const lower = opens.charAt(0).toLowerCase() + opens.slice(1);
  if (w.kind === "rolling" && Number(w.days) > 0 && iso) {
    const open = addDays(iso, -Number(w.days));
    if (open <= today) return `Bookings open ${lower}, so a table for ${longDate(iso)} is already bookable: book now.`;
    return `Bookings open ${lower}, so book on ${longDate(open)} for ${longDate(iso)}.`;
  }
  return `Bookings open ${lower}.${iso ? ` Your meal is on ${longDate(iso)}.` : ""}`;
}
function foodSlot(f: any, meal: "lunch" | "dinner" | "evening", ans: TripAnswers, iso: string | null): Slot {
  const cuisine = f.cuisine ? String(f.cuisine) : null;
  const area = f.area ? String(f.area) : "";
  const what = f.category === "pub" ? "pub" : f.category === "bar" ? "bar" : f.category === "cafe" ? "cafe" : f.category === "street_food" ? "street food" : "restaurant";
  const lead = f.category === "street_food" ? `Street food${area ? ` in ${area}` : ""}.` : cuisine && f.category !== "pub" && f.category !== "bar"
    ? `${cuisine} ${what === "cafe" ? "cafe" : "food"}${area ? ` in ${area}` : ""}.`
    : `${what[0].toUpperCase()}${what.slice(1)}${area ? ` in ${area}` : ""}.`;
  const bits: string[] = [];
  const deal = dealLine(f, ans, iso, meal);
  if (deal) bits.push(deal);
  else if (f.typical_spend) bits.push(`${String(f.typical_spend).replace(/\.$/, "")}.`);
  else if (f.price_band) bits.push(`Price band ${f.price_band}.`);
  if (f.nearest_station) bits.push(`Nearest station: ${f.nearest_station}.`);
  if (f.booking_url && meal !== "lunch") bits.push("Book ahead for dinner.");
  return {
    slot: meal, kind: "food", slug: f.slug ?? `place-${f.id}`, title: f.name, area: area || prettyArea(""),
    text: [lead, ...bits].join(" "),
    url: f.article_url || f.website, bookAhead: false, checkTimes: true,
  };
}

// ---------------------------------------------------------------- theatre
const POP_RANK: Record<string, number> = { High: 3, Medium: 2, Low: 1 };
/** An evening at the theatre: up to three shows running that night from Theatre Geek's list, the ticked kinds first. */
function showEvening(shows: any[], iso: string | null, subs: string[], used: Set<string>, today: string): Slot {
  const genres = subs.map((s) => SHOW_GENRE[s]).filter(Boolean);
  const night = iso ?? today;
  const on = shows.filter((s) => s.from && s.from <= night && (!s.to || s.to >= (iso ? night : addDays(today, 60))) && !used.has(s.slug)
    && (!genres.length || genres.includes(s.genre)));
  on.sort((a, b) => (POP_RANK[b.popularity] ?? 0) - (POP_RANK[a.popularity] ?? 0)
    || (a.location === "West End" ? 0 : 1) - (b.location === "West End" ? 0 : 1) || a.name.localeCompare(b.name));
  const pick = on.slice(0, 3);
  for (const s of pick) used.add(s.slug);
  const tg = "https://www.londontheatregeek.co.uk";
  if (!pick.length) {
    return {
      slot: "evening", kind: "event", slug: "west-end-show", title: "A West End show", area: "West End",
      text: "Pick a show and a seat on London Theatre Geek, which lists what is on and where to sit. Book ahead for weekends.",
      url: tg + "/", bookAhead: true, checkTimes: false,
    };
  }
  const [first, ...rest] = pick;
  const kind = genres.length === 1 ? SHOW_WORD[genres[0]] : "show";
  const others = rest.length ? ` Also on ${iso ? "that night" : "now"}: ${rest.map((s) => `${s.name} at the ${s.venue.replace(/^The /, "")}`).join(" and ")}.` : "";
  return {
    slot: "evening", kind: "event", slug: "show-" + first.slug, title: first.name, area: first.venue,
    text: `A ${first.genre === "Entertainment" ? "show" : SHOW_WORD[first.genre] ?? kind} at the ${first.venue.replace(/^The /, "")}.${others} Compare seats and prices on London Theatre Geek${iso && [5, 6].includes(weekdayOf(iso)) ? ", and book ahead: weekend nights sell first" : ""}.`,
    url: `${tg}/shows/${first.slug}`, bookAhead: true, checkTimes: true,
  };
}

// ---------------------------------------------------------------- tours

const TOUR_ALIAS: Record<string, string> = {
  "madame-tussauds-london": "madame-tussauds", "ifs-cloud-cable-car": "ifs-cloud-cable-car",
  "the-view-from-the-shard": "the-view-from-the-shard", "emirates-stadium-tour": "emirates-stadium-tour",
};
function tourFor(slug: string, tours: any[]): { title: string; url: string } | null {
  const want = TOUR_ALIAS[slug] ?? slug;
  const t = tours.find((x) => x.slug === want) ?? tours.find((x) => x.slug === slug.replace(/-london$/, ""));
  if (!t || !t.provider_id) return null;
  return { title: String(t.title), url: `https://www.getyourguide.com/activity/-t${t.provider_id}?partner_id=${GYG_PARTNER}` };
}
const STUDIO_TOUR = { title: "London: Harry Potter Warner Bros Studio Tour with Transfers", url: `https://www.getyourguide.com/activity/-t31392?partner_id=${GYG_PARTNER}` };
// One line per day trip, each taken from the guide the trip links to. A trip with no line here keeps "plus the journey".
const GETTING_THERE: Record<string, string> = {
  bath: "Great Western runs direct from London Paddington to Bath Spa in 1 hour 15 minutes",
  "bicester-village": "the Chiltern train from London Marylebone takes about 56 minutes",
  "blenheim-palace": "Chiltern from London Marylebone to Oxford Parkway, then the S7 bus",
  "bletchley-park": "London Northwestern runs direct from London Euston to Bletchley, typically about 50 minutes",
  "brighton-and-the-seven-sisters": "under an hour by direct train from Victoria or London Bridge to Brighton, with the Seven Sisters a bus ride further on",
  cambridge: "the fast Great Northern train from King's Cross takes 49 minutes",
  canterbury: "Southeastern's high-speed line from St Pancras reaches Canterbury West in 54 to 58 minutes",
  "chessington-world-of-adventures": "train from London Waterloo to Chessington South, 36 minutes, then a 10-minute walk",
  "hever-castle": "Southern from London Bridge or Victoria to Hever station, then about a mile on foot",
  "leeds-castle": "Southeastern from London Victoria to Bearsted or Hollingbourne in 70 to 75 minutes, then a 5-minute taxi",
  "legoland-windsor": "train from Paddington to Windsor & Eton Central changing at Slough, 28 to 38 minutes, then the 702 or 703 bus",
  "liverpool-beatles": "Avanti West Coast from London Euston to Liverpool Lime Street takes just over two hours",
  oxford: "train from Paddington takes 55 minutes",
  "paultons-park": "direct train from Waterloo to Southampton Central, about 1 hour 20 minutes on the fastest trains, then the X7 bus",
  rye: "no direct train: Southeastern high-speed from St Pancras to Ashford, then the Marshlink line",
  "stratford-upon-avon": "Chiltern from London Marylebone with a change at Leamington Spa",
  "thorpe-park": "train from London Waterloo to Staines, 34 to 38 minutes, then the 950 bus",
  "warwick-castle": "Chiltern runs direct from London Marylebone to Warwick, then a 15-minute walk",
  whitstable: "the fastest trains from London St Pancras take around 1 hour 15 minutes",
  "warner-bros-studio-tour-london": "train from London Euston to Watford Junction, 18 to 21 minutes, then the free shuttle bus",
};

function dayTripTour(c: Cand, tours: any[]): { title: string; url: string } | null {
  const direct = tourFor(c.slug, tours);
  if (direct) return direct;
  if (c.slug === "warner-bros-studio-tour-london") return STUDIO_TOUR;
  const place = c.title.replace(/,.*$/, "").replace(/ (Castle|Palace|Park|Tour)$/i, "");
  return { title: `Day tours from London: ${place}`, url: `https://www.getyourguide.com/s/?q=${encodeURIComponent(place + " day trip from London")}&partner_id=${GYG_PARTNER}` };
}

// ---------------------------------------------------------------- hotels

function hotelCoords(h: any, all: any[], cands: Cand[]): Pt | null {
  if (hasPt(h)) return h;
  const slug = areaSlug(h.area ?? "");
  const same = all.filter((x) => areaSlug(x.area ?? "") === slug && hasPt(x));
  return centroid(same) ?? centroid(cands.filter((c) => c.areaSlug === slug));
}
const viaHotelsCom = (h: any): string | null => (h.affiliateUrl && /hotels\.com/.test(h.affiliateUrl) ? h.affiliateUrl : null);
function withSid(url: string, sid: string): string {
  return url.replace(/^(https:\/\/www\.anrdoezrs\.net\/links\/\d+\/type\/dlg)\/(?!sid\/)/, `$1/sid/${sid}/`);
}
const HOTEL_BANDS: Record<string, string[]> = { budget: ["£", "££"], mid: ["££", "£££"], luxury: ["£££", "££££"] };
const BAND_WORD: Record<string, string> = { "£": "budget", "££": "mid-range", "£££": "upmarket", "££££": "luxury" };

function pickHotels(ans: TripAnswers, hotels: any[], cands: Cand[], used: Cand[]): Plan["hotels"] {
  if (ans.stay.kind !== "suggest") return [];
  const wanted = HOTEL_BANDS[ans.stay.hotelBudget] ?? HOTEL_BANDS.mid;
  const target = centroid(used.filter((c) => !c.dayTrip)) ?? CENTRE;
  const scored = hotels
    .filter((h) => h.name && (viaHotelsCom(h) || h.website))
    .map((h) => {
      const pt = hotelCoords(h, hotels, cands);
      if (!pt) return null;
      const bandPenalty = wanted[0] === h.priceBand ? 0 : wanted.includes(h.priceBand) ? 0.6 : 4;
      const zone = Number(h.zone);
      const s = km(target, pt) + bandPenalty + (Number.isFinite(zone) && zone > 2 ? 1.5 : 0) + (viaHotelsCom(h) ? 0 : 0.8);
      return { h, s };
    })
    .filter(Boolean) as { h: any; s: number }[];
  scored.sort((a, b) => a.s - b.s || String(a.h.slug).localeCompare(String(b.h.slug)));
  const out: Plan["hotels"] = [];
  for (const { h } of scored) {
    if (wanted.indexOf(h.priceBand) < 0) continue;
    out.push({
      name: h.name, area: h.area ?? "",
      url: viaHotelsCom(h) ? withSid(viaHotelsCom(h)!, "trip-planner") : h.website,
      priceNote: h.typicalFrom ? String(h.typicalFrom) : `${BAND_WORD[h.priceBand] ?? "mid-range"} price band`,
    });
    if (out.length === 3) break;
  }
  return out;
}

// ---------------------------------------------------------------- the plan

function resolveDates(ans: TripAnswers, today: string): { dates: string[] | null; n: number } {
  let n = Math.round(Number(ans.days) || 0);
  const a = parseISO(ans.arrive) ? String(ans.arrive).slice(0, 10) : null;
  const d = parseISO(ans.depart) ? String(ans.depart).slice(0, 10) : null;
  if (a && a >= today) {
    const span = d && d >= a ? diffDays(a, d) + 1 : (n || 1);
    n = Math.min(MAX_DAYS, Math.max(1, span));
    return { dates: Array.from({ length: n }, (_, i) => addDays(a, i)), n };
  }
  return { dates: null, n: Math.min(MAX_DAYS, Math.max(1, n || 1)) };
}

function tripTitle(n: number, dates: string[] | null): string {
  const word = n === 1 ? "One day" : `${NUM_WORDS[n][0].toUpperCase()}${NUM_WORDS[n].slice(1)} days`;
  return dates ? `${word} in London, ${dateRange(dates[0], dates[dates.length - 1])}` : `${word} in London`;
}
function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
const CHILD_LABEL: Record<string, string> = { under5: "children under 5", "5to11": "children aged 5 to 11", teens: "teenagers" };

export function buildPlan(answers: TripAnswers, data: PlannerData, today: string = new Date().toISOString().slice(0, 10)): Plan {
  // Old stored trips carry "film-harry-potter"; it means both new interests.
  const expand = (xs: string[]) => [...new Set(xs.flatMap((i) => (i === "film-harry-potter" ? ["film", "harry-potter"] : [i])))] as Interest[];
  const subsIn: Record<string, string[]> = { ...((answers.subs ?? {}) as Record<string, string[]>) };
  if (subsIn["film-harry-potter"]) { subsIn.film = [...(subsIn.film ?? []), ...subsIn["film-harry-potter"]]; delete subsIn["film-harry-potter"]; }
  const ans: TripAnswers = { ...answers, interests: expand(answers.interests ?? []), subs: subsIn as TripAnswers["subs"] };
  const { dates, n } = resolveDates(ans, today);
  const relaxed = ans.pace === "relaxed";
  const daytimeSlots = relaxed ? 2 : 3;
  const minutesCap = relaxed ? 400 : 520;

  const travel = TRAVEL.filter((x) => (ans.travel ?? []).includes(x));
  const onFoot = travel.includes("walk"), byTube = travel.includes("tube"), byBoat = travel.includes("boat");
  const tight = onFoot && !byTube && !travel.includes("bus");   // every stop within a walk of the next
  const spread = byTube && !onFoot;                             // up to two parts of town a day

  // --- candidates
  const base: Cand[] = [];
  for (const a of data.attractions ?? []) { const c = attractionCand(a); if (c) base.push(c); }
  const attractionsByName = base.map((c) => ({ c, key: normName(c.title) }));
  const sightNorm = attractionsByName.map((x) => x.key);

  // --- their saved list: work out what each item is
  const asked = ans.saved ?? [];
  const wishCands = new Map<string, Cand[]>();      // item id -> the sights, walks and events it means
  const wishEvents = new Map<any, SavedPick>();
  const wishShows: { item: SavedPick; show: any }[] = [];
  const wishFood: { item: SavedPick; f: any }[] = [];
  const wishAreas = new Map<string, SavedPick>();
  // A place with no page of its own to link to links to the page it was saved from.
  const ownLink = (f: any) => f.article_url || f.website ? f : { ...f, website: SITE + (wishFood.find((x) => x.f === f)?.item.url ?? "/") };
  let wishHotel: { item: SavedPick; h: any } | null = null;
  const wish = (item: SavedPick, c: Cand) => { c.saved ??= item; wishCands.set(item.id, [...(wishCands.get(item.id) ?? []), c]); };
  for (const item of asked) {
    const g = guideOf(item), kind = kindOf(item);
    if (kind === "g") {
      if (/-area-guide$/.test(g)) { wishAreas.set(areaSlug(g), item); continue; }
      const own = base.filter((c) => c.raw.guide && String(c.raw.guide).split("#")[0] === g);
      const words = tokensOf(g);
      const named = own.filter((c) => c.kind === "walk" || (own.length <= 3 && [...tokensOf(c.slug)].some((x) => words.has(x))));
      for (const c of named.slice(0, 2)) wish(item, c);
      continue;
    }
    if (kind === "s") {
      const show = byName(item.name, data.shows ?? [], (x: any) => x.name);
      const e = show ? null : byName(item.name, data.events ?? [], (x: any) => x.name);
      if (show) wishShows.push({ item, show });
      else if (e) wishEvents.set(e, item);
      continue;
    }
    const hotelFirst = /hotel|where-to-stay|hostel/.test(g);
    const h = byName(item.name, data.hotels ?? [], (x: any) => x.name);
    const c = hotelFirst && h ? null : byName(item.name, base, (x) => x.title);
    const f = c || (hotelFirst && h) ? null : byName(item.name, data.food ?? [], (x: any) => x.name);
    if (c) wish(item, c);
    else if (f) wishFood.push({ item, f });
    else if (h) wishHotel ??= { item, h };
    else { const e = byName(item.name, data.events ?? [], (x: any) => x.name); if (e) wishEvents.set(e, item); }
  }

  // Events: fixed-date ones become evening slots; exhibitions at a sight annotate that sight; the rest join the pool.
  const eventPool: Cand[] = [];
  const exhibitionAt = new Map<string, any[]>();
  const fixedEvents: Cand[] = [];
  const tripFirst = dates?.[0], tripLast = dates?.[dates.length - 1];
  for (const e of dates ? (data.events ?? []) : []) {
    const start = e.starts_on ?? null, end = e.ends_on ?? e.starts_on ?? null;
    if (!end) continue;
    if (tripFirst && tripLast && ((start && start > tripLast) || end < tripFirst)) continue;
    if (!dates && start && start > addDays(today, 120)) continue;
    const wanted = wishEvents.get(e);
    if (e.type === "film" && !wanted && !subsOf(ans, "film").includes("screenings")) continue;
    const ints = eventInterests(e);
    if (!ints.length && !wanted) continue;
    const key = normName(e.venue_name ?? "");
    const at = key.length >= 6 ? attractionsByName.find((x) => x.key.includes(key) || key.includes(x.key) || key.split(" ").slice(0, 2).join(" ") === x.key.split(" ").slice(0, 2).join(" ") && key.length > 8) : null;
    const single = start && end && start === end;
    if ((e.type === "exhibition" || e.type === "installation") && at) {
      const arr = exhibitionAt.get(at.c.slug) ?? [];
      arr.push(e); exhibitionAt.set(at.c.slug, arr);
      if (wanted) wish(wanted, at.c);
      continue;
    }
    const guide = eventGuide(e);
    const gslug = guide ? areaSlug(guide) : "";
    const pt = hasPt(e) ? e : at?.c ?? centroid(base.filter((c) => c.areaSlug === gslug));
    if (!pt) continue;
    const bookAhead = ["sport", "sporting-event", "concert", "immersive-theatre", "secret-cinema", "dining-experience"].includes(e.type)
      || /required|recommended/i.test(String(e.attributes?.["Booking Required"] ?? ""));
    const c: Cand = {
      slug: `event-${e.id}`, title: String(e.name), kind: "event", areaSlug: gslug || areaSlug(e.place_area ?? ""),
      area: ((x: string) => (/[A-Z]/.test(x) ? x : prettyArea(x)))(e.place_area || (/area-guide$/.test(String(guide)) ? gslug : "") || String(e.venue_name ?? "").split(",")[0]), lat: pt.lat, lng: pt.lng, minutes: eventMinutes(e), free: false, price: null,
      interests: new Set(ints), headline: false, firstTimer: false, children: null, timed: false, booking: bookAhead ? "recommended" : "none",
      bookAhead, indoor: "mixed", raw: { kind: "event" }, isEvent: true, ev: e, dayTrip: false, end: { lat: pt.lat, lng: pt.lng },
      url: guide ? (e.attributes?.guide ? guideUrl(String(guide)) : guideUrl(String(guide))) : (e.url || `${SITE}/whats-on/`), score: 0,
    };
    if (wanted) wish(wanted, c);
    if (EVENING_TYPES.has(e.type) && !((e.type === "sport" || e.type === "sporting-event") && !single)) { c.eveningOnly = true; if (single) c.fixedDate = start; fixedEvents.push(c); } else eventPool.push(c);
  }

  // Exhibitions raise the sight they are in when they match the reader's interests.
  const interestSet = new Set<string>(ans.interests);
  const exNoteFor = (c: Cand, iso: string | null): string | undefined => {
    const exs = (exhibitionAt.get(c.slug) ?? []).filter((e) => {
      if (!wishEvents.has(e) && !(interestSet.has("art") || interestSet.has("museums") || interestSet.has("history-royalty"))) return false;
      if (!iso) return !e.starts_on || e.starts_on <= addDays(today, 30);
      return (!e.starts_on || e.starts_on <= iso) && (!e.ends_on || e.ends_on >= iso);
    });
    if (!exs.length) return undefined;
    const e = exs.sort((x, y) => String(x.ends_on ?? "9").localeCompare(String(y.ends_on ?? "9")))[0];
    return `Exhibition on: ${e.name}${e.ends_on ? `, until ${dayMonth(e.ends_on)} ${parseISO(e.ends_on)!.y}` : ""}.`;
  };

  const pool = [...base, ...eventPool];
  for (const c of pool) {
    c.score = scoreCand(c, ans);
    if (!c.isEvent && exhibitionAt.has(c.slug) && (interestSet.has("art") || interestSet.has("museums"))) c.score += 1.5;
  }
  for (const c of fixedEvents) c.score = scoreCand(c, ans);

  // --- stay area: a mild pull towards where they sleep
  let home: Pt | null = null;
  if (ans.stay.kind === "area") {
    const slug = areaSlug(ans.stay.area);
    home = centroid(base.filter((c) => c.areaSlug === slug && !c.dayTrip))
      ?? centroid((data.hotels ?? []).filter((h: any) => areaSlug(h.area ?? "") === slug && hasPt(h)));
  }

  if (!home && ans.stay.kind === "unknown" && wishHotel) home = hotelCoords(wishHotel.h, data.hotels ?? [], base);

  // --- day trip: at most one, only on a trip of three days or more
  const used = new Set<string>();
  const dayIso = (i: number) => (dates ? dates[i] : null);
  const tripDays = Array.from({ length: n }, (_, i) => i);
  const dayTripsWanted = interestSet.has("day-trips");
  const requested = ([0, 1, 2, 3].includes(Number(ans.dayTrips)) ? Number(ans.dayTrips) : 0);
  const dayTripPlan = new Map<number, Cand>();
  let dayTripNote: string | null = null;
  // A given count is planned exactly (capped so a London day remains). Otherwise the old rules, at most one.
  const wishTrips = pool.filter((c) => c.saved && c.dayTrip).length;
  const wishDates = new Set(asked.map((x) => x.on).filter(Boolean));
  const dayTripAllowed = requested > 0 || wishTrips > 0 ? n >= 2 : dayTripsWanted ? n >= 2 : n >= 3 && (n >= 4 || !ans.firstVisit || interestSet.has("harry-potter") || subsOf(ans, "film").includes("studio-tours"));
  const kindGroup = (c: Cand) => Object.keys(SUB_SLUGS).filter((k) => k.startsWith("day-trips:") && SUB_SLUGS[k].includes(c.slug) && k !== "day-trips:film").map((k) => k.slice(10))[0] ?? "other";
  if (dayTripAllowed) {
    // Ranked by sub-options and interests (both in the score), spread across kinds when there is more than one.
    const dts = pool.filter((c) => c.dayTrip && (requested > 0 || dayTripsWanted || c.score >= 4.5)).sort((x, y) => y.score - x.score || x.slug.localeCompare(y.slug));
    const matchDates = new Set(fixedEvents.filter((c) => MATCH_TYPES.has(c.ev.type) && c.fixedDate && c.score > 1).map((c) => c.fixedDate));
    const wantCount = Math.min(n - 1, 3, Math.max(requested > 0 ? requested : 1, Math.min(wishTrips, 2)));
    const chosenGroups: string[] = [];
    for (let k = 0; k < wantCount; k++) {
      const prefer = wantCount === 1 ? (n >= 4 ? Math.floor(n / 2) : 1) : Math.min(n - 2, Math.max(1, Math.round(((k + 1) * n) / (wantCount + 1)) - 1));
      const order = [...tripDays].sort((x, y) => Math.abs(x - prefer) - Math.abs(y - prefer) || x - y);
      const ranked = dts
        .filter((c) => ![...dayTripPlan.values()].some((p) => p.slug === c.slug))
        .map((c) => ({ c, v: c.score - 3 * chosenGroups.filter((g) => g === kindGroup(c)).length }))
        .sort((x, y) => y.v - x.v || x.c.slug.localeCompare(y.c.slug));
      search: for (const { c } of ranked) {
        for (const i of order) {
          if (dayTripPlan.has(i) || dayTripPlan.has(i - 1) || dayTripPlan.has(i + 1)) continue;   // never on consecutive days
          if (dates && (matchDates.has(dates[i]) || wishDates.has(dates[i]))) continue;
          if (availC(c, dayIso(i)).ok) { dayTripPlan.set(i, c); chosenGroups.push(kindGroup(c)); break search; }
        }
      }
    }
  }
  if (requested > 0 && dayTripPlan.size < requested) {
    const word = ["no", "One", "Two", "Three"][requested];
    const got = dayTripPlan.size;
    dayTripNote = `${word} day trip${requested === 1 ? "" : "s"} didn't fit ${NUM_WORDS[n] ?? n} day${n === 1 ? "" : "s"} with these dates; we planned ${got === 0 ? "none, so every day is in London" : NUM_WORDS[got]}.`;
  }

  const londonPool = pool.filter((c) => !c.dayTrip);

  // --- evenings from their saved list: a show on the night they saved, or else on a night it runs
  const eveningOf = new Map<number, Slot>();
  const missed = new Map<string, string>();          // item id -> why it is not in the plan
  const isXmas = (i: number) => dayIso(i)?.slice(5) === "12-25";
  const showSlot = (show: any, iso: string | null): Slot => ({ ...showEvening([{ ...show, from: "2000-01-01", to: null }], iso, [], new Set(), today), saved: true });
  for (const { item, show } of [...wishShows].sort((a, b) => (a.item.on ?? "9").localeCompare(b.item.on ?? "9"))) {
    const runs = (i: number) => { const d = dayIso(i); return !d ? !show.to || show.to >= today : ((!show.from || show.from <= d) && (!show.to || show.to >= d)); };
    const can = tripDays.filter((i) => !dayTripPlan.has(i) && !eveningOf.has(i) && !isXmas(i) && runs(i) && (!item.on || dayIso(i) === item.on || !dates));
    const i = can.find((x) => !dayIso(x) || weekdayOf(dayIso(x)!) !== 0) ?? can[0];
    if (i === undefined) { missed.set(item.id, item.on && dates && !dates.includes(item.on) ? `You saved it for ${dayMonth(item.on)}, which is outside this trip.` : tripDays.some(runs) ? "There wasn't an evening left for it." : dates ? "It isn't running while you're here." : "Its run has finished."); continue; }
    eveningOf.set(i, showSlot(show, dayIso(i)));
  }
  // Anything else saved for one date in the trip: we know its name and place, so it takes that evening.
  for (const item of asked) {
    if (kindOf(item) !== "s" || !item.on || !dates?.includes(item.on) || wishCands.has(item.id) || wishShows.some((x) => x.item === item)) continue;
    const i = dates.indexOf(item.on);
    if (dayTripPlan.has(i) || eveningOf.has(i)) { missed.set(item.id, "Something else on your list is on that evening."); continue; }
    eveningOf.set(i, {
      slot: "evening", kind: "event", slug: `saved-${item.id.slice(2)}`, title: item.name, area: item.where ?? "",
      text: `${item.where ? `At ${item.where}. ` : ""}Check the start time on your ticket.`, url: SITE + item.url, bookAhead: true, checkTimes: true, saved: true,
      ...(item.at ? { at: [...item.at, ...item.at] } : {}),
    });
  }

  // --- boats: Greenwich first, then the canal on a longer stay, and an evening on the river
  const outingOf = new Map<number, "greenwich" | "canal">();
  const atGreenwich = (c: Cand) => km(GREENWICH, c) <= 1.3 || km(GREENWICH, c.end) <= 1.3;
  let hops = 0;
  if (byBoat) {
    for (const c of base) if ((c.slug === "thames-clippers" || c.slug === "london-waterbus") && !c.saved) used.add(c.slug);
    const busy = new Set(fixedEvents.filter((c) => c.fixedDate && MATCH_TYPES.has(c.ev.type) && c.score > 1).map((c) => c.fixedDate));
    const free = tripDays.filter((i) => !dayTripPlan.has(i) && !isXmas(i) && !(dates && busy.has(dates[i])));
    const past = ["history-royalty", "museums", "art", "science"].some((x) => interestSet.has(x));
    const canalFirst = !past && ["parks-walks", "food-markets", "shopping", "family"].some((x) => interestSet.has(x));
    // Saved sights elsewhere come first, so a full list leaves room for one boat day at most.
    const wishes = londonPool.filter((c) => c.saved && !atGreenwich(c) && km(CAMDEN_LOCK, c) > 1.45).length;
    let want = free.length >= 4 ? 2 : Math.min(1, free.length);
    if (free.length === 1 && !past && ans.firstVisit) want = 0;    // one day, first visit: the river bus between the big sights instead
    while (want > 0 && wishes > (free.length - want) * daytimeSlots) want--;
    const takes = (kind: "greenwich" | "canal", order: number[]) => {
      for (const i of order) {
        const iso = dayIso(i), md = iso?.slice(5) ?? "";
        if (outingOf.has(i) || (kind === "canal" && (md >= "12-24" || (md && md <= "01-03")))) continue;
        const there = londonPool.filter((c) => (kind === "greenwich" ? km(GREENWICH, c) <= 1.3 : km(CAMDEN_LOCK, c) <= 1.45) && availC(c, iso).ok);
        if (there.length) { outingOf.set(i, kind); return; }
      }
    };
    const early = [...free].sort((a, b) => Math.abs(a - 1) - Math.abs(b - 1));
    const late = [...free].sort((a, b) => Math.abs(a - (n >= 5 ? n - 2 : n - 1)) - Math.abs(b - (n >= 5 ? n - 2 : n - 1)));
    const kinds = (canalFirst ? ["canal", "greenwich"] : ["greenwich", "canal"]) as ("greenwich" | "canal")[];
    if (want > 0) takes(kinds[0], early);
    if (want > 1) takes(kinds[1], late);
    if (ans.budget !== "shoestring" && ans.children === "none" && n >= 2) {
      const ok = tripDays.filter((i) => !dayTripPlan.has(i) && !eveningOf.has(i) && !["12-24", "12-25", "12-26", "12-31", "01-01"].includes(dayIso(i)?.slice(5) ?? ""));
      const i = ok.sort((a, b) => Number(outingOf.has(a)) - Number(outingOf.has(b)) || Math.abs(a - (n - 2)) - Math.abs(b - (n - 2)))[0];
      if (i !== undefined) eveningOf.set(i, eveningCruise(ans.budget === "treat"));
    }
  }
  const greenwichDay = [...outingOf.values()].includes("greenwich");
  const openDaysCount = (c: Cand) => (dates ? dates.filter((d) => availC(c, d).ok).length : n);
  const days: PlanDay[] = [];
  const usedForHotels: Cand[] = [];
  const foodUsed = new Set<string>();
  const foodBook = new Map<string, string>();
  const mkFood = (f: any, meal: "lunch" | "dinner", a: TripAnswers, iso: string | null): Slot => {
    const slot = foodSlot(f, meal, a, iso);
    const why = bookingWhy(f, iso, today, meal);
    if (why) { slot.bookAhead = true; foodBook.set(slot.slug + "@" + (iso ?? meal), why); slot.text = slot.text.replace(" Book ahead for dinner.", ""); }
    return slot;
  };
  const bookNow: Plan["bookNow"] = [];
  const bookSeen = new Set<string>();
  let showNights = 0;
  // Theatre nights: one, or two on a trip of five days or more; three when theatre is a top priority.
  const showNightCap = (ans.loves ?? []).includes("theatre") ? Math.min(3, n) : n >= 5 ? 2 : 1;
  const showsUsed = new Set<string>();
  let walksPicked = 0;
  const dayInfo: { n: number; iso: string | null; picks: { c: Cand; slot: string }[]; skip: boolean; outing?: string }[] = [];
  const mealDays: { day: PlanDay; at: Pt; iso: string | null }[] = [];
  const noInterests = ans.interests.length === 0;
  const groupCount: Record<string, number> = {};

  for (const i of tripDays) {
    const iso = dayIso(i);
    const slots: Slot[] = [];
    const areas: string[] = [];

    // ---- a day trip takes the whole day
    if (dayTripPlan.has(i)) {
      const c = dayTripPlan.get(i)!;
      used.add(c.slug);
      const av = availC(c, iso);
      const tour = dayTripTour(c, data.tours ?? []);
      const note = null as string | null;
      const how = GETTING_THERE[c.slug];
      const facts = [how ? `Allow ${hoursText(c.minutes)} on site; getting there: ${how}` : `Allow ${hoursText(c.minutes)} on site plus the journey`];
      if (c.raw.timed_entry === true) facts.push("book a timed slot"); else if (c.booking === "required") facts.push("booking is required"); else if (c.booking === "recommended") facts.push("book ahead");
      if (!c.free && c.price) facts.push(`adults ${money(c.price)}`);
      if (av.check) facts.push("check opening times before you go");
      slots.push({
        slot: "morning", kind: "attraction", slug: c.slug, title: c.title, area: c.area,
        text: `${note ? note + ". " : ""}${facts.join("; ").replace(/^./, (x) => x.toUpperCase())}. This is the whole day.`,
        url: c.url, bookAhead: c.bookAhead, checkTimes: av.check, tour: tour ?? undefined, ...(c.saved ? { saved: true } : {}),
      });
      areas.push(c.area);
      usedForHotels.push(c);
      days.push({ n: i + 1, date: iso, weekday: iso ? WD_FULL[weekdayOf(iso)] : null, areas, slots });
      dayInfo.push({ n: i + 1, iso, picks: [{ c, slot: "morning" }], skip: true });
      continue;
    }

    // ---- a fixed-date event (a match, a one-night concert) is the main event of its day
    const todays = iso ? fixedEvents.filter((c) => c.score > 1 && !used.has(c.slug) && availC(c, iso).ok).sort((a, b) => (MATCH_TYPES.has(b.ev.type) && b.fixedDate === iso ? 1 : 0) - (MATCH_TYPES.has(a.ev.type) && a.fixedDate === iso ? 1 : 0) || b.score - a.score || a.slug.localeCompare(b.slug)) : [];
    const matchCand = todays.length && todays[0].fixedDate === iso && MATCH_TYPES.has(todays[0].ev.type) ? todays[0] : null;
    const outing = matchCand ? undefined : outingOf.get(i);
    const dayLimit = matchCand ? 1 : outing === "greenwich" ? daytimeSlots : outing === "canal" ? daytimeSlots - 1 : daytimeSlots;

    // ---- an anchored set of daytime picks
    const sameGround = (c: Cand) => !!matchCand && (c.raw.kind === "tour" || c.raw.kind === "sport" || /stadium|ground/i.test(c.title)) && km(matchCand, c) < 1.5;
    const inReach = (c: Cand) => outing === "greenwich" ? km(GREENWICH, c) <= 1.3 : outing === "canal" ? km(CAMDEN_LOCK, c) <= 1.45 : !greenwichDay || !!c.saved || !atGreenwich(c);
    const open = londonPool.filter((c) => !used.has(c.slug) && !AFTER_DARK.has(c.slug) && !sameGround(c) && inReach(c)).map((c) => ({ c, av: availC(c, iso) })).filter((x) => x.av.ok);
    const picks: Pick[] = [];
    const fits = (x: Pick) => {
      const t = [...picks, x];
      if (t.reduce((s, p) => s + p.c.minutes, 0) > minutesCap && picks.length > 0) return false;
      return arrange(t, iso) !== null;
    };
    const near = (x: Pick) => {
      const cen = centroid(picks.map((p) => p.c));
      return cen ? Math.min(km(cen, x.c), km(cen, x.c.end)) : (home ? km(home, x.c) * 0.3 : 0);
    };
    const scarcity = (c: Cand) => (dates && n > 1 && openDaysCount(c) <= Math.ceil(n / 2) ? (c.saved ? 5 : 1.2) : 0);
    const walkWanted = interestSet.has("parks-walks") || onFoot;
    const walkOk = (c: Cand) => c.kind !== "walk" || walkWanted || !!c.saved;
    let loose = false;
    const byRiver = (list: Pick[], x: Pick) => byBoat && !outing && hops < 2 && list.length === 1 && !!(hop(list[0].c, x.c) ?? hop(x.c, list[0].c));
    // More saved places than days left: two of them may share a day even across town.
    const savedAcross = (list: Pick[], x: Pick) => {
      if (!x.c.saved || !list.some((p) => p.c.saved)) return false;
      const waiting = londonPool.filter((c) => c.saved && !used.has(c.slug) && !list.some((p) => p.c === c)).length;
      return waiting > tripDays.filter((j) => j > i && !dayTripPlan.has(j) && !outingOf.has(j)).length;
    };
    const clustered = (list: Pick[], x: Pick) => {
      if (savedAcross(list, x)) return list.every((p) => apart(p.c, x.c) <= 9);
      // One ride across town a day; after that, only places close to one we already have.
      const crossed = list.length > 1 && list.some((p) => list.some((q) => apart(p.c, q.c) > 3.5));
      if (!list.length || spread || crossed || byRiver(list, x)) {
        if (list.length <= 1) return list.every((p) => apart(p.c, x.c) <= 9);
        return list.some((p) => apart(p.c, x.c) <= 1.6) && list.every((p) => apart(p.c, x.c) <= 9) && new Set([...list, x].map((p) => p.c.areaSlug)).size <= 3;
      }
      const reach = tight && !loose ? 2 : list.length === 1 ? 4 : 3.5;
      if (list.some((p) => apart(p.c, x.c) > reach)) return false;
      return new Set([...list.map((p) => p.c.areaSlug), x.c.areaSlug]).size <= 2;
    };
    const fill = () => {
      while (picks.length < dayLimit) {
        let best: Pick | null = null, bestV = -Infinity;
        for (const x of open) {
          if (picks.some((p) => p.c.slug === x.c.slug)) continue;
          if (x.c.kind === "walk" && picks.some((p) => p.c.kind === "walk")) continue;
          if (!walkOk(x.c)) continue;
          if (picks.some((p) => overlaps(p.c, x.c))) continue;
          if (!fits(x)) continue;
          const d = near(x);
          if (picks.length > 0 && !clustered(picks, x)) continue;
          if (matchCand && km(matchCand, x.c) > 9) continue;
          const sameKind = picks.some((p) => p.c.raw?.kind && p.c.raw.kind === x.c.raw?.kind);
          const shopBoost = interestSet.has("shopping") && (x.c.raw?.kind === "shopping" || (x.c.shop?.length ?? 0) > 0)
            ? (picks.some((p) => p.c.raw?.kind === "shopping") ? (x.c.raw?.kind === "shopping" ? -1.5 : 0) : 3.5) : 0;
          const mix = noInterests ? (picks.some((p) => groupOf(p.c) === groupOf(x.c)) ? 1.5 : 0) + 0.5 * (groupCount[groupOf(x.c)] ?? 0) : 0;
          const river = byRiver(picks, x);
          const v = x.c.score + (river ? 2.5 : 0) + (wishAreas.has(x.c.areaSlug) && !usedForHotels.some((c) => c.areaSlug === x.c.areaSlug) ? 9 : 0) + shopBoost - mix - (sameKind ? 1.8 : 0) - (matchCand ? km(matchCand, x.c) * 0.4 : 0) + (picks.length === 0 ? scarcity(x.c) + (x.c.bookAhead ? 0.6 : 0) : 0) - (river ? Math.min(d, 1.5) : d) * (picks.length ? (spread ? 0.35 : tight ? 1.8 : 1.1) : 1) + (x.av.check ? -0.4 : 0.2);
          if (v > bestV + 1e-9 || (Math.abs(v - bestV) < 1e-9 && best && x.c.slug < best.c.slug)) { bestV = v; best = x; }
        }
        if (!best) break;
        picks.push(best);
      }
    };
    fill();
    if (tight && picks.length < dayLimit) { loose = true; fill(); }
    // A reader who asked for parks and walks, or likes to walk, gets one of our walks every ordinary day.
    if (walkWanted && !matchCand && !outing && !picks.some((p) => p.c.kind === "walk")) {
      loose = true;
      const walks = open.filter((x) => x.c.kind === "walk" && !overlaps(picks[0]?.c ?? x.c, x.c));
      const pen = (x: Pick) => x.c.score - (picks.length ? km(centroid(picks.map((p) => p.c))!, x.c) * 0.8 : 0) - (home ? km(home, x.c) * 0.3 : 0);
      const ranked = walks.sort((p, q) => pen(q) - pen(p) || p.c.slug.localeCompare(q.c.slug));
      let done = false;
      // 1. a walk near the day's sights: add it, or swap it for the weakest sight
      for (const w of ranked) {
        const trial = (list: Pick[]) => list.every((p) => canSlot(p.c, iso, 0) || true) && clustered(list.filter((p) => p !== list[list.length - 1]), list[list.length - 1]) && arrange(list, iso) !== null;
        if (picks.length < dayLimit) {
          const list = [...picks, w];
          if (trial(list) && list.reduce((t, p) => t + p.c.minutes, 0) <= minutesCap) { picks.push(w); done = true; break; }
        } else {
          const order = [...picks].sort((p, q) => p.c.score - q.c.score);
          for (const out of order) {
            if (out.c.saved || (out.c.bookAhead && out.c.timed)) continue;
            const rest = picks.filter((p) => p !== out);
            const list = [...rest, w];
            if (trial(list) && list.reduce((t, p) => t + p.c.minutes, 0) <= minutesCap) { picks.splice(0, picks.length, ...list); done = true; break; }
          }
          if (done) break;
        }
      }
      // 2. nothing near: build the day around the best walk instead
      if (!done && ranked.length && !picks.some((p) => p.c.saved)) {
        const w = ranked.sort((p, q) => q.c.score - (home ? km(home, q.c) * 0.3 : 0) - (p.c.score - (home ? km(home, p.c) * 0.3 : 0)))[0];
        picks.splice(0, picks.length, w);
        fill();
      }
    }
    const ordered = arrange(picks, iso) ?? picks;
    for (const p of ordered) groupCount[groupOf(p.c)] = (groupCount[groupOf(p.c)] ?? 0) + 1;
    dayInfo.push({ n: i + 1, iso, picks: ordered.map((p, k) => ({ c: p.c, slot: k === 0 ? "morning" : "afternoon" })), skip: !!matchCand, outing });
    walksPicked += ordered.filter((p) => p.c.kind === "walk").length;
    const slotNames: ("morning" | "afternoon")[] = ordered.map((_, k) => (k === 0 ? "morning" : "afternoon"));
    if (outing) slots.push(outing === "greenwich" ? greenwichBoat(ans.budget === "shoestring") : canalBoat());
    ordered.forEach((p, k) => {
      used.add(p.c.slug);
      const c = p.c;
      const cw = !iso ? closedWeekdays(c.raw) : [];
      const undatedClosed = cw.length ? `closed ${listWords(cw.map((d) => WD_FULL[d] + "s"))}` : "";
      const seas = !iso && /open \d|closed throughout/.test(String(c.raw.seasonal ?? "").toLowerCase()) ? String(c.raw.seasonal).replace(/^./, (x) => x.toLowerCase()) : "";
      const band = bandOf(ans);
      const childFit = band && c.children?.[band] === "good" ? `suits ${CHILD_LABEL[band]}` : "";
      const text = slotText(c, { check: p.av.check, undatedClosed: undatedClosed || seas, exNote: c.isEvent ? undefined : exNoteFor(c, iso), childFit, hours: c.isEvent ? undefined : hoursFact(c.raw, iso), undated: !iso, station: byTube });
      let tour: { title: string; url: string } | undefined;
      if (k === 0 && !c.isEvent && !(ans.budget === "shoestring") && !c.free) tour = tourFor(c.slug, data.tours ?? []) ?? undefined;
      slots.push({
        slot: slotNames[k], kind: c.kind, slug: c.slug, title: c.title, area: c.area, text, url: c.url,
        bookAhead: c.bookAhead, checkTimes: p.av.check || c.isEvent, tour, ...(c.saved ? { saved: true } : {}),
      });
      areas.push(c.area);
      usedForHotels.push(c);
    });

    // ---- evening: a dated event on this date, else a late-opening sight on a packed day
    let evening: Slot | null = null;
    let eveningCand: Cand | null = null;
    let matchSlot: Slot | null = null;
    if (matchCand) {
      const c = matchCand;
      used.add(c.slug);
      eveningCand = c;
      matchSlot = {
        slot: "afternoon", kind: "event", slug: c.slug, title: c.title, area: c.area,
        text: slotText(c, { check: true, undatedClosed: "", undated: false }).replace("check the start time", c.ev.type === "sport" || c.ev.type === "sporting-event" ? "check the kick-off time" : "check the start time"),
        url: c.url, bookAhead: true, checkTimes: true,
      };
    }
    const planned = eveningOf.get(i);
    if (planned && (planned.saved || !todays.length)) {
      evening = planned;
    } else if (matchCand) {
      // the match is the evening
    } else if (todays.length) {
      const c = todays[0];
      used.add(c.slug);
      eveningCand = c;
      evening = {
        slot: "evening", kind: "event", slug: c.slug, title: c.title, area: c.area,
        text: slotText(c, { check: true, undatedClosed: "", undated: false }).replace("check the start time", c.ev.type === "sport" || c.ev.type === "sporting-event" ? "check the kick-off time" : "check the start time"),
        url: c.url, bookAhead: true, checkTimes: true, ...(c.saved ? { saved: true } : {}),
      };
    } else if (interestSet.has("theatre") && showNights < showNightCap && (!iso || (weekdayOf(iso) !== 0 && iso.slice(5) !== "12-25"))) {
      showNights++;
      evening = showEvening(data.shows ?? [], iso, subsOf(ans, "theatre"), showsUsed, today);
    } else if (!relaxed || pool.some((c) => c.saved && AFTER_DARK.has(c.slug) && !used.has(c.slug))) {
      const cen = centroid(ordered.map((p) => p.c)) ?? home ?? CENTRE;
      const lateOk = pool
        .filter((c) => !used.has(c.slug) && !c.dayTrip && !c.isEvent && c.score > 2)
        .map((c) => ({ c, av: availC(c, iso) }))
        .filter(({ c, av }) => {
          if (!av.ok || c.minutes < 45) return false;
          if (c.kind === "walk" || c.raw.kind === "church") return false;
          if (AFTER_DARK.has(c.slug)) return !!c.saved || (!!iso && Date.parse(iso) - Date.parse(today) > 45 * 86400000);
          if (relaxed) return false;
          if (c.interests.has("nightlife")) return true;
          const close = closeMinutes(c.raw, iso);
          return close != null && close >= 20 * 60;
        })
        .sort((x, y) => (y.c.score - km(cen, y.c) * 0.5) - (x.c.score - km(cen, x.c) * 0.5) || x.c.slug.localeCompare(y.c.slug));
      if (lateOk.length) {
        const { c, av } = lateOk[0];
        used.add(c.slug);
        eveningCand = c;
        evening = {
          slot: "evening", kind: c.kind, slug: c.slug, title: c.title, area: c.area,
          text: slotText(AFTER_DARK.has(c.slug) ? { ...c, note: KEYS_NOTE } : c, { check: av.check && !AFTER_DARK.has(c.slug), undatedClosed: "", hours: hoursFact(c.raw, iso), undated: !iso, station: byTube }),
          url: c.url, bookAhead: c.bookAhead || AFTER_DARK.has(c.slug), checkTimes: av.check, ...(c.saved ? { saved: true } : {}),
        };
      }
    }

    // ---- one meal: dinner when there is an evening plan, lunch otherwise
    const dayPts = [...ordered.map((p) => p.c), ...(eveningCand ? [eveningCand] : [])];
    const meal: "lunch" | "dinner" = evening && evening.kind !== "boat" ? "dinner" : "lunch";
    // Lunch goes between the last morning sight and the first afternoon one, within a short walk of both;
    // dinner goes next to the evening plan. Only if nothing fits is the net widened, to the nearer side.
    const mornC = ordered.filter((_, k) => slotNames[k] === "morning").map((p) => p.c);
    const aftC = ordered.filter((_, k) => slotNames[k] !== "morning").map((p) => p.c);
    const across = mornC.length && aftC.length && apart(mornC[mornC.length - 1], aftC[0]) > 2 && (spread || !!(byBoat && hop(mornC[mornC.length - 1], aftC[0])));
    // When the day crosses town between the two, lunch waits for the far side.
    const lunchAnchors: Pt[] = across ? [aftC[0]] : [...(mornC.length ? [mornC[mornC.length - 1].end] : []), ...(aftC.length ? [aftC[0]] : [])];
    const mealAnchors: Pt[] = meal === "dinner" && eveningCand ? [eveningCand]
      : lunchAnchors.length ? lunchAnchors : [(matchCand ?? home ?? CENTRE) as Pt];
    const dayTitlesHere = [...ordered.map((p) => p.c.title), ...(eveningCand ? [eveningCand.title] : [])];
    const pickMeal = (m: "lunch" | "dinner", extra: string[] = []) =>
      pickFood(data.food ?? [], mealAnchors, ans, foodUsed, m, [...dayTitlesHere, ...extra], sightNorm, 1.5)
      ?? pickFood(data.food ?? [], mealAnchors.length > 1 ? [mealAnchors[mealAnchors.length - 1]] : mealAnchors, ans, foodUsed, m, [...dayTitlesHere, ...extra], sightNorm, 2);
    const savedMeal = wishFood
      .filter(({ f: x }) => x.category !== "bar" && hasPt(x) && !foodUsed.has(x.id))
      .map(({ f: x }) => ({ x, d: Math.min(...mealAnchors.map((a) => km(a, x))) }))
      .filter(({ d }) => d <= 1.6).sort((p, q) => p.d - q.d)[0]?.x;
    const f = iso?.slice(5) === "12-25" ? null : savedMeal ? ownLink(savedMeal) : pickMeal(meal);
    // A second choice nearby, so a full or closed restaurant doesn't end the plan. Same scoring, so ticked
    // cuisines still lead, but never the main pick and never a place planned elsewhere in the trip.
    const withAlt = (slot: Slot, main: any, m: "lunch" | "dinner"): Slot => {
      const b = pickFood(data.food ?? [], [main as Pt, ...mealAnchors], ans, foodUsed, m, [...dayTitlesHere, main.name], sightNorm, 1.2);
      if (b) {
        foodUsed.add(b.id);
        const bs = foodSlot(b, m, ans, iso);
        slot.alt = { title: bs.title, url: bs.url, area: bs.area, text: bs.text };
      }
      return slot;
    };
    const final: Slot[] = [];
    const morning = slots.filter((s) => s.slot === "morning");
    const after = slots.filter((s) => s.slot === "afternoon");
    if (meal === "lunch") {
      final.push(...morning);
      if (f) { foodUsed.add(f.id); final.push(withAlt(mkFood(f, "lunch", ans, iso), f, "lunch")); }
      final.push(...after);
    } else {
      final.push(...morning, ...after);
      if (f) { foodUsed.add(f.id); final.push(withAlt(mkFood(f, "dinner", ans, iso), f, "dinner")); }
      if (evening) final.push(evening);
    }
    if (matchSlot && evening) final.push(matchSlot);
    if (meal === "lunch" && evening) final.push(evening);
    if (matchSlot && !evening) final.push(matchSlot);
    // The river bus goes in before the stop it takes you to, or before lunch when lunch is on that side.
    if (byBoat && !outing && iso?.slice(5) !== "12-25") for (let k = 1; k < ordered.length && hops < 2; k++) {
      const ride = hop(ordered[k - 1].c, ordered[k].c);
      if (!ride) continue;
      const to = final.findIndex((s) => s.slug === ordered[k].c.slug);
      const lunchThere = final[to - 1]?.kind === "food" && f && km(f, ordered[k].c) < km(f, ordered[k - 1].c.end);
      final.splice(lunchThere ? to - 1 : to, 0, ride);
      hops++;
      break;
    }
    if (!areas.length && eveningCand) areas.push(eveningCand.area);
    if (matchSlot && !areas.includes(matchSlot.area) && areas.length < 2) areas.push(matchSlot.area);

    days.push({ n: i + 1, date: iso, weekday: iso ? WD_FULL[weekdayOf(iso)] : null, areas: [...new Set(areas)].slice(0, spread ? 3 : 2), slots: final });
    const middle = centroid(dayPts);
    if (middle && iso?.slice(5) !== "12-25") mealDays.push({ day: days[days.length - 1], at: middle, iso });
    if (eveningCand) usedForHotels.push(eveningCand);
  }

  // --- saved restaurants and bars that no day passed: give each the nearest day with a meal to spare
  const isSavedFood = (s: Slot) => s.kind === "food" && !!s.saved;
  for (const d of mealDays) for (const s of d.day.slots) if (s.kind === "food" && wishFood.some(({ f }) => foodUsed.has(f.id) && (f.slug ?? `place-${f.id}`) === s.slug)) s.saved = true;
  for (const { item, f } of wishFood) {
    if (foodUsed.has(f.id)) continue;
    const bar = f.category === "bar";
    // Lunch breaks up the day, so it has to be nearby; dinner can be a ride away.
    const evenings = (d: PlanDay) => d.slots.some((x) => x.slot === "dinner") || !d.slots.some((x) => x.slot === "lunch");
    const spots = mealDays.filter((d) => hasPt(f) && km(d.at, f) <= (bar || evenings(d.day) ? (spread ? 7 : 4.5) : 2)).sort((a, b) => km(a.at, f) - km(b.at, f));
    for (const { day, iso } of spots) {
      const s = day.slots;
      const at = s.findIndex((x) => x.kind === "food" && !isSavedFood(x));
      const eve = s.findIndex((x) => x.slot === "evening" || (x.kind === "event" && x.slot === "afternoon"));
      const meal = bar ? "evening" : at >= 0 ? (s[at].slot as "lunch" | "dinner") : "dinner";
      if (bar ? eve >= 0 : at < 0 && s.some((x) => x.slot === "dinner" || (x.slot === "evening" && x.kind === "boat"))) continue;
      const slot = { ...(bar ? foodSlot(ownLink(f), "evening", ans, iso) : mkFood(ownLink(f), meal as "lunch" | "dinner", ans, iso)), saved: true };
      if (!bar && at >= 0) s[at] = slot; else if (!bar && eve >= 0) s.splice(eve, 0, slot); else s.push(slot);
      foodUsed.add(f.id);
      break;
    }
    if (!foodUsed.has(f.id)) missed.set(item.id, spots.length ? "No meal was free on the days near it." : "It is too far from the days planned here.");
  }

  // --- rainy-day swaps: the best open indoor sight near the day, for its most outdoor item
  const planned = new Set(days.flatMap((d) => d.slots.map((x) => x.slug)));
  const outdoorRank = (c: Cand) => (c.indoor === "no" ? 2 : c.indoor === "mixed" ? 1 : 0);
  let anyOutdoor = false;
  for (const di of dayInfo) {
    const items = di.picks.filter((p) => !p.c.isEvent);
    const y = [...items].sort((a, b) => outdoorRank(b.c) - outdoorRank(a.c))[0];
    if (!y || outdoorRank(y.c) === 0) continue;
    anyOutdoor = true;
    if (di.skip) continue;
    const day = days.find((d) => d.n === di.n)!;
    const cen = centroid(di.picks.map((p) => p.c));
    if (!cen) continue;
    const k = Math.max(0, di.picks.indexOf(y));
    let best: { c: Cand; av: Avail } | null = null, bestV = -Infinity;
    for (const c of base) {
      if (c.indoor !== "yes" || c.kind === "walk" || c.dayTrip || planned.has(c.slug)) continue;
      if (di.picks.some((p) => overlaps(p.c, c))) continue;
      const d = km(cen, c);
      if (d > (di.outing ? 1.7 : 5)) continue;
      const av = availC(c, di.iso);
      if (!av.ok || !canSlot(c, di.iso, Math.min(k, 1))) continue;
      const v = c.score - d * 0.8 + (av.check ? -0.4 : 0.2);
      if (v > bestV + 1e-9 || (Math.abs(v - bestV) < 1e-9 && best && c.slug < best.c.slug)) { bestV = v; best = { c, av }; }
    }
    if (!best) continue;
    planned.add(best.c.slug);
    const c = best.c;
    const facts = slotText(c, { check: best.av.check, undatedClosed: "", hours: hoursFact(c.raw, di.iso), undated: !di.iso });
    day.rainSwap = {
      slot: (y.slot === "morning" ? "morning" : "afternoon"), kind: c.kind, slug: c.slug, title: c.title, area: c.area,
      text: `instead of ${y.c.title}. ${facts}`, url: c.url, bookAhead: c.bookAhead, checkTimes: best.av.check, instead: y.c.slug,
    };
  }

  // --- our walking routes near the plan, listed at the end as alternatives (never in the day itself)
  const walkUsed = new Set(days.flatMap((d) => d.slots.filter((x) => x.kind === "walk").map((x) => x.slug)));
  const walkOffers: { day: PlanDay; c: Cand; d: number }[] = [];
  for (const di of dayInfo) {
    if (di.skip) continue;
    const day = days.find((d) => d.n === di.n);
    if (!day || day.slots.some((x) => x.kind === "walk")) continue;
    const cen = centroid(di.picks.map((p) => p.c));
    if (!cen) continue;
    let best: Cand | null = null, bestV = -Infinity;
    for (const c of base) {
      if (c.kind !== "walk" || c.dayTrip || walkUsed.has(c.slug) || !c.url.includes("/articles/")) continue;
      if (ans.children === "under5" && !EASY_WALKS.has(c.slug)) continue;
      const d = km(cen, c);
      if (d > 1.6) continue;
      const v = -d + (c.headline ? 0.3 : 0);
      if (v > bestV + 1e-9 || (Math.abs(v - bestV) < 1e-9 && best && c.slug < best.slug)) { bestV = v; best = c; }
    }
    if (!best) continue;
    walkOffers.push({ day, c: best, d: km(cen, best) });
  }
  const walks: NonNullable<Plan["walks"]> = [];
  const walkDays = new Set<number>();
  for (const { day, c } of walkOffers.sort((a, b) => a.d - b.d || a.day.n - b.day.n)) {
    if (walks.length >= 3 || walkUsed.has(c.slug) || walkDays.has(day.n)) continue;
    walkUsed.add(c.slug);
    walkDays.add(day.n);
    const when = `Day ${day.n}${day.weekday ? ` (${day.weekday})` : ""}`;
    const where = day.areas.length ? ` in ${listWords(day.areas)}` : "";
    walks.push({
      title: c.title, url: c.url,
      text: `Starts near your ${when} plan${where}. About ${hoursText(c.minutes).replace(/^about /, "")} on foot, step by step with a map; swap it in for a sight if you'd rather be outside.`,
    });
  }
  walks.sort((a, b) => a.text.localeCompare(b.text, "en", { numeric: true }));

  // --- tips: sourced from our theatre guide, Theatre Geek and the rain guide
  const tips: NonNullable<Plan["tips"]> = [];
  if (interestSet.has("theatre")) {
    const guide = `${SITE}/articles/london-theatre-guide/`;
    const best = (dates ?? []).filter((d) => [2, 3, 4].includes(weekdayOf(d))).map((d) => longDate(d));
    const dated = best.length ? ` Your ${listWords(best)} ${best.length === 1 ? "evening is" : "evenings are"} the cheaper nights.` : "";
    tips.push({
      title: "Go midweek for cheaper seats",
      text: `Tuesday, Wednesday and Thursday evenings are the best value, midweek matinees are the quietest houses, and Saturday evening carries the highest prices. January and February cost less than the rest of the year.${dated}`,
      url: guide,
    });
    tips.push({
      title: "TKTS on the day",
      text: "The official TKTS booth is on the south side of Leicester Square, open Monday to Saturday 10.30am to 6pm and Sunday 11am to 4pm. Discounted seats are also sold online at officiallondontheatre.com/todays-tickets. The shops nearby with similar signage are unrelated.",
      url: guide,
    });
    tips.push({
      title: "Day seats, rush tickets and lotteries",
      text: "Day seats are a few cheap seats released at the box office on the morning of the performance, rush tickets are the same idea through an app, and lotteries are a free ballot. None is guaranteed, and which shows run them changes constantly.",
      url: "https://www.londontheatregeek.co.uk/guides/cheap-theatre-tickets",
    });
  }
  tips.push(...travelTips(travel, tripLast ?? null));
  if (dayTripNote) tips.push({ title: "Day trips", text: dayTripNote, url: `${SITE}/articles/day-trips-from-london/` });
  if (anyOutdoor) {
    tips.push({
      title: "If it rains",
      text: "Part of your plan is outdoors. Our London in the rain guide lists the areas that work when it is wet, with the theatre, cinema and immersive shows nearby.",
      url: `${SITE}/articles/london-in-the-rain/`,
    });
  }

  // --- book-now list: timed and required first, then the rest, each once
  const rank = (s: Slot, d: PlanDay) => {
    const a = (data.attractions ?? []).find((x: any) => x.slug === s.slug);
    return (a?.timed_entry === true ? 0 : a?.booking === "required" ? 1 : s.kind === "event" ? 2 : s.kind === "food" ? 4 : 3) * 100 + d.n;
  };
  const cand: { s: Slot; d: PlanDay }[] = [];
  for (const d of days) for (const s of d.slots) if (s.bookAhead && (s.kind !== "food" || foodBook.has(s.slug + "@" + (d.date ?? s.slot)))) cand.push({ s, d });
  cand.sort((x, y) => rank(x.s, x.d) - rank(y.s, y.d));
  for (const { s, d } of cand) {
    if (bookSeen.has(s.slug)) continue;
    bookSeen.add(s.slug);
    const a = (data.attractions ?? []).find((x: any) => x.slug === s.slug);
    const fwhy = s.kind === "food" ? foodBook.get(s.slug + "@" + (d.date ?? s.slot)) : undefined;
    if (fwhy) { bookNow.push({ title: s.title, why: fwhy, url: s.url }); continue; }
    const why = a?.timed_entry === true ? "Entry is by timed ticket" : a?.booking === "required" ? "Booking is required" : s.kind === "event" ? "Tickets are needed" : "Booking ahead is recommended";
    bookNow.push({ title: s.title, why: d.date ? `${why}. You are there on ${longDate(d.date)}.` : `${why}. It is on day ${d.n}.`, url: s.url });
  }

  // --- their saved list: what went in, and a line on each thing that didn't
  const inPlan = new Set(days.flatMap((d) => d.slots.map((s) => s.slug)));
  const left: NonNullable<Plan["saved"]>["left"] = [];
  let placed = 0;
  for (const item of asked) {
    const cs = wishCands.get(item.id) ?? [];
    const food = wishFood.find((x) => x.item === item)?.f, show = wishShows.find((x) => x.item === item)?.show;
    const area = [...wishAreas].find(([, x]) => x === item)?.[0];
    if (cs.some((c) => inPlan.has(c.slug)) || inPlan.has(`saved-${item.id.slice(2)}`) || (food && foodUsed.has(food.id))
      || (show && inPlan.has("show-" + show.slug)) || (area && usedForHotels.some((c) => c.areaSlug === area))) { placed++; continue; }
    let text = missed.get(item.id) ?? "";
    if (!text && wishHotel?.item === item) text = ans.stay.kind === "unknown" ? "Your days are planned from here." : "";
    if (!text && cs.length && dates && !cs.some((c) => dates.some((d) => availC(c, d).ok))) text = "Closed on the days you're here.";
    if (!text && item.on && dates && !dates.includes(item.on)) text = `You saved it for ${dayMonth(item.on)}, which is outside this trip.`;
    if (!text && item.until && dates && item.until < dates[0]) text = `It ends on ${dayMonth(item.until)}, before you arrive.`;
    if (!text && cs.length) text = cs[0].dayTrip ? "It needs a whole day, and there wasn't one spare." : "There wasn't room for it this time.";
    const spot: Pt | null = item.at ? { lat: item.at[0], lng: item.at[1] } : null;
    if (!text && spot) {
      const near = mealDays.map((d) => ({ d, km: km(d.at, spot) })).sort((a, b) => a.km - b.km)[0];
      if (near && near.km <= 1.6) text = `Close to day ${near.d.day.n}${near.d.day.areas[0] ? `, in ${near.d.day.areas[0]}` : ""}.`;
    }
    if (!text && item.until && dates) text = item.until >= dates[dates.length - 1] ? "It is on for the whole of your trip." : `It is on until ${dayMonth(item.until)}.`;
    if (!text && area) text = "There wasn't a day left for this area.";
    if (!text && kindOf(item) === "g") text = "One to read before you go.";
    left.push({ title: item.name, text, url: SITE + item.url });
  }

  // --- title, intro, hotels
  const title = tripTitle(n, dates);
  const wanted = ans.interests.map((i) => INTEREST_LABEL[i]).filter(Boolean);
  const intro: string[] = [];
  const shape = tight ? "each day close enough to walk" : spread ? "each day in one or two parts of town a Tube ride apart, with the stops in each close together" : "each day built around one or two neighbouring areas";
  intro.push(`${relaxed ? "Two sights a day" : "Three sights and an evening a day"}, ${shape}${wanted.length ? `, picked for ${listWords(wanted)}` : ans.firstVisit ? ", with a mix of London's main sights" : ", with a mix of sights from across London"}.`);
  const extra: string[] = [];
  if (ans.children !== "none") extra.push(`Sights are chosen for ${CHILD_LABEL[ans.children]}.`);
  if (ans.budget === "shoestring") extra.push("Free and cheap places come first.");
  else if (ans.budget === "treat") extra.push("Meals lean towards the dearer end.");
  if (asked.length) extra.push(placed === asked.length ? `Everything you ticked from your list is in.` : placed ? `${placed} of the ${asked.length} things from your list ${placed === 1 ? "is" : "are"} in; the rest are at the end.` : "Nothing from your list fitted; it is at the end.");
  if (onFoot && walksPicked) extra.push(`It includes ${NUM_WORDS[walksPicked] ?? walksPicked} of our walking routes.`);
  const boatDays = days.filter((d) => d.slots.some((s) => s.kind === "boat")).map((d) => String(d.n));
  if (boatDays.length) extra.push(`You're on the water on ${boatDays.length > 1 ? "days" : "day"} ${listWords(boatDays)}.`);
  if (!dates) extra.push("You gave no dates, so check each place's opening days and hours before you go.");
  if (bookNow.length) extra.push(`Book ${bookNow.length === 1 ? "the place" : "the places"} in the list below before you travel.`);
  const hotels = pickHotels(ans, data.hotels ?? [], base, usedForHotels);

  return {
    title, intro: [...intro, ...extra].join(" "),
    days, bookNow, hotels, ...(tips.length ? { tips } : {}), ...(walks.length ? { walks } : {}),
    ...(asked.length ? { saved: { asked: asked.length, placed, left } } : {}), ...(travel.length ? { travel } : {}), generatedAt: new Date().toISOString(), version: 1,
  };
}
