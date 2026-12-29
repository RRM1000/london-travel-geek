export type Interest = "museums"|"art"|"science"|"history-royalty"|"theatre"|"food-markets"|"nightlife"|"shopping"|"parks-walks"|"film"|"harry-potter"|"sport"|"views"|"free"|"family"|"day-trips";

export type Travel = "walk"|"tube"|"bus"|"boat";
/** One item from the reader's saved list. `url` is always a path on our own site; `at` is where it is, when known. */
export interface SavedPick { id: string; name: string; url: string; where?: string; on?: string; until?: string; at?: [number, number]; }

// Old stored trips may still carry "film-harry-potter"; the engine reads it as both "film" and "harry-potter".
export interface TripAnswers {
  arrive?: string; depart?: string;   // ISO dates; or days alone
  days?: number;                       // 1-7
  interests: Interest[];
  dayTrips?: 0|1|2|3;                             // how many day trips they want; the day-trips chip and subs say what kind
  // day-trips: castles-palaces | cities | coast | theme-parks | film
  // shopping: high-street | luxury | department-stores | vintage | malls | antiques | markets
  subs?: Partial<Record<Interest, string[]>>;   // optional sub-options per ticked interest; they only add weight
  loves?: Interest[];                            // ticked interests marked top priority: more weight, and more theatre nights
  budget: "shoestring"|"mid"|"treat";
  children: "none"|"under5"|"5to11"|"teens";
  pace: "relaxed"|"packed";
  firstVisit: boolean;
  travel?: Travel[];                             // how they like to get around; none means no preference
  saved?: SavedPick[];                           // ticked items from their saved list, planned before anything else
  stay: { kind: "area"; area: string } | { kind: "unknown" } | { kind: "suggest"; hotelBudget: "budget"|"mid"|"luxury" };
}

export interface PlannerData { attractions: any[]; events: any[]; food: any[]; hotels: any[]; tours: any[]; shows?: any[]; }

export interface Slot {
  slot: "morning"|"afternoon"|"evening"|"lunch"|"dinner";
  kind: "attraction"|"walk"|"event"|"food"|"boat";
  slug: string; title: string; area: string;
  text: string;            // one or two house-style sentences
  url: string;             // our guide on www.londontravelgeek.co.uk, else the operator
  bookAhead: boolean;      // timed entry or booking required/recommended
  checkTimes: boolean;     // hours unknown for that day
  tour?: { title: string; url: string };   // GYG, partner_id=WWP7I0R
  saved?: boolean;         // it was on their saved list
  at?: number[];           // boats: where it leaves and where it lands, [lat, lng, lat, lng]
  instead?: string;        // rainSwap only: the slug of the stop it replaces
  alt?: { title: string; url: string; area: string; text: string };   // food only: a second choice nearby
}

export interface PlanDay { n: number; date: string|null; weekday: string|null; areas: string[]; slots: Slot[];
  rainSwap?: Slot;   // best indoor sight nearby; text reads "instead of <Y>. ..."; render as "If it rains: <title> <text>"
}

export interface Plan {
  title: string; intro: string;
  days: PlanDay[];
  bookNow: { title: string; why: string; url: string }[];
  hotels: { name: string; area: string; url: string; priceNote: string }[];
  tips?: { title: string; text: string; url: string }[];
  walks?: { title: string; text: string; url: string }[];   // our walking routes near the plan, offered as alternatives
  saved?: { asked: number; placed: number; left: { title: string; text: string; url: string }[] };   // their saved list: what went in, what didn't and why
  travel?: Travel[];
  generatedAt: string; version: 1;
}
