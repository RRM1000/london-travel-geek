export type Interest = "museums"|"art"|"science"|"history-royalty"|"theatre"|"food-markets"|"nightlife"|"shopping"|"parks-walks"|"film-harry-potter"|"sport"|"views"|"free"|"family";

export interface TripAnswers {
  arrive?: string; depart?: string;   // ISO dates; or days alone
  days?: number;                       // 1-7
  interests: Interest[];
  budget: "shoestring"|"mid"|"treat";
  children: "none"|"under5"|"5to11"|"teens";
  pace: "relaxed"|"packed";
  firstVisit: boolean;
  stay: { kind: "area"; area: string } | { kind: "unknown" } | { kind: "suggest"; hotelBudget: "budget"|"mid"|"luxury" };
}

export interface PlannerData { attractions: any[]; events: any[]; food: any[]; hotels: any[]; tours: any[]; }

export interface Slot {
  slot: "morning"|"afternoon"|"evening"|"lunch"|"dinner";
  kind: "attraction"|"walk"|"event"|"food";
  slug: string; title: string; area: string;
  text: string;            // one or two house-style sentences
  url: string;             // our guide on www.londontravelgeek.co.uk, else the operator
  bookAhead: boolean;      // timed entry or booking required/recommended
  checkTimes: boolean;     // hours unknown for that day
  tour?: { title: string; url: string };   // GYG, partner_id=WWP7I0R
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
  generatedAt: string; version: 1;
}
