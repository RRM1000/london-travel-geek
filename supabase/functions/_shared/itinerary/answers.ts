// Checks what the trip planner form sent and returns a TripAnswers, or null if anything is off. Unknown values
// are dropped. Used by the newsletter function, by the preview (scripts/lib/planner-dev.mjs) and by the tests.
import { cleanItem } from "../../saved-list/merge.ts";
import type { Interest, SavedPick, Travel, TripAnswers } from "./types.ts";
import { TRAVEL } from "./travel.ts";

export const MAX_SAVED = 40;
const clean = (a: unknown, allowed: string[]) =>
  (Array.isArray(a) ? a : []).map(String).map((s) => s.trim().toLowerCase().slice(0, 40)).filter((s) => allowed.includes(s)).slice(0, 20);
const INTERESTS = ["museums", "art", "science", "history-royalty", "theatre", "food-markets", "nightlife", "shopping",
  "parks-walks", "film", "harry-potter", "day-trips", "sport", "views", "free", "family"];
// Optional narrowing per ticked interest (TripAnswers.subs). Anything else is dropped.
const CUISINES = ["italian", "chinese", "japanese", "indian", "korean", "thai", "vietnamese", "middle-eastern", "turkish",
  "greek", "mexican", "spanish", "french", "caribbean", "british"];
const SUBS: Record<string, string[]> = {
  "food-markets": [...CUISINES.map((c) => `cuisine:${c}`), "street-food", "pubs", "markets"],
  shopping: ["high-street", "luxury", "department-stores", "vintage", "malls", "antiques"],
  film: ["screenings", "filming-locations", "studio-tours"],
  "day-trips": ["castles-palaces", "cities", "coast", "theme-parks", "film"],
  museums: ["art", "science", "history"],
  sport: ["football", "rugby", "tennis", "cricket"],
  art: ["old-masters", "modern", "british", "street-art"],
  theatre: ["musicals", "plays", "comedy", "dance"],
  "history-royalty": ["palaces", "military", "churches", "ancient", "literary"],
  "parks-walks": ["big-parks", "gardens", "walks", "water", "swimming"],
  views: ["free", "paid"],
};
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? v as T : null;
const isoDay = (v: unknown): string | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
};
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T12:00:00Z`) / 86400000);

// Checks the form's answers and returns a TripAnswers, or null if anything is off.
export function parseAnswers(a: unknown, today: string): TripAnswers | null {
  if (!a || typeof a !== "object") return null;
  const x = a as Record<string, unknown>;
  // An old stored or cached form may still send "film-harry-potter": it means both.
  const rawInterests = (Array.isArray(x.interests) ? x.interests : []).flatMap((i) =>
    i === "film-harry-potter" ? ["film", "harry-potter"] : [i]);
  const interests = [...new Set(clean(rawInterests, INTERESTS))] as Interest[];
  const budget = oneOf(x.budget, ["shoestring", "mid", "treat"] as const);
  const children = oneOf(x.children, ["none", "under5", "5to11", "teens"] as const);
  const pace = oneOf(x.pace, ["relaxed", "packed"] as const);
  if (!budget || !children || !pace || typeof x.firstVisit !== "boolean") return null;

  const out: TripAnswers = { interests, budget, children, pace, firstVisit: x.firstVisit, stay: { kind: "unknown" } };
  if (x.arrive || x.depart) {
    const arrive = isoDay(x.arrive), depart = isoDay(x.depart);
    if (!arrive || !depart || arrive < today || depart < arrive) return null;
    const days = dayNumber(depart) - dayNumber(arrive) + 1;
    if (days > 7) return null;
    out.arrive = arrive;
    out.depart = depart;
  } else {
    const days = Number(x.days);
    if (!Number.isInteger(days) || days < 1 || days > 7) return null;
    out.days = days;
  }

  // Sub-options only count under an interest that is ticked, and only the values listed above.
  if (x.subs && typeof x.subs === "object" && !Array.isArray(x.subs)) {
    const subs: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(x.subs as Record<string, unknown>)) {
      if (!(interests as string[]).includes(k) || !SUBS[k]) continue;
      const picked = [...new Set(clean(v, SUBS[k]))];
      if (picked.length) subs[k] = picked;
    }
    if (Object.keys(subs).length) out.subs = subs as TripAnswers["subs"];
  }

  // Top priorities: only interests that are ticked.
  const loves = [...new Set(clean(x.loves, interests as string[]))] as Interest[];
  if (loves.length) out.loves = loves;

  // How they like to get around, and the items they ticked from their saved list.
  const travel = clean(x.travel, TRAVEL) as Travel[];
  if (travel.length) out.travel = [...new Set(travel)];
  const saved = (Array.isArray(x.saved) ? x.saved : []).slice(0, MAX_SAVED).flatMap((v): SavedPick[] => {
    const item = cleanItem({ ...(v as object), t: 1 }, Date.now());
    if (!item) return [];
    const { id, name, url, where, on, until } = item;
    const at = (v as { at?: unknown }).at;
    const near = Array.isArray(at) && at.length === 2 && at.every((n) => typeof n === "number" && Number.isFinite(n)) && at[0] > 50 && at[0] < 53 && at[1] > -3 && at[1] < 2;
    return [{ id, name, url, ...(where && { where }), ...(on && { on }), ...(until && { until }), ...(near && { at: [at[0], at[1]] as [number, number] }) }];
  });
  if (saved.length) out.saved = saved.filter((s, i) => saved.findIndex((o) => o.id === s.id) === i);

  // How many day trips: a whole number from 0 to 3, nothing else.
  if (x.dayTrips !== undefined && x.dayTrips !== null) {
    if (typeof x.dayTrips !== "number" || !Number.isInteger(x.dayTrips) || x.dayTrips < 0 || x.dayTrips > 3) return null;
    out.dayTrips = x.dayTrips as TripAnswers["dayTrips"];
  }

  const s = x.stay as Record<string, unknown> | undefined;
  if (s && s.kind === "area") {
    if (typeof s.area !== "string" || !/^[a-z0-9-]{2,40}$/.test(s.area)) return null;
    out.stay = { kind: "area", area: s.area };
  } else if (s && s.kind === "suggest") {
    const hotelBudget = oneOf(s.hotelBudget, ["budget", "mid", "luxury"] as const);
    if (!hotelBudget) return null;
    out.stay = { kind: "suggest", hotelBudget };
  }
  return out;
}
