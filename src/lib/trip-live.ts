// Journey times, weather and the calendar file for /my-trip/.
//
// Everything here is asked for by the reader's own browser, from free open services: TfL's journey planner
// and MET Norway's forecast. Each answer is kept on the device, so a plan opened again underground still
// shows them. Anything that does not answer is left out.

export type Slot = { slot: string; kind?: string; slug?: string; title: string; area?: string; url?: string; text?: string; at?: number[] };
export type Day = { n: number; weekday?: string; date?: string; slots?: Slot[] };
type Point = [number, number];
export type Leg = { minutes: number; how: string; steps?: string; map: string };
export type Weather = { high: number; low: number; rain: number; wetHours: number; wet: boolean; words: string };

const HOUR = 3_600_000;
function keep(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), value })); } catch { /* full, or private browsing */ }
}
function kept<T>(key: string, maxAge = Infinity): T | null {
  try {
    const hit = JSON.parse(localStorage.getItem(key) || "null");
    return hit && Date.now() - hit.at < maxAge ? hit.value : null;
  } catch { return null; }
}
export const store = { keep, kept };

let places: Promise<Record<string, number[]>> | null = null;
export const loadPlaces = () =>
  (places ??= fetch("/trip-places.json").then((r) => (r.ok ? r.json() : {})).then((p) => (keep("ltg-places", p), p)).catch(() => kept("ltg-places") ?? {}));

const venueKey = (s: string) => "v:" + s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'").replace(/\s*\(.*$/, "").replace(/^the /, "").replace(/,/g, "").replace(/ theatre$/, "").trim();
function points(slot: Slot, all: Record<string, number[]>): { from: Point; to: Point } | null {
  // A boat, or a saved item the site has no page of facts for, carries its own positions.
  const p = slot.at ?? all[slot.slug ?? ""] ?? all[venueKey(slot.area ?? "")];
  // `to` is where you arrive and `from` is where you leave: different only for a walk.
  return p ? { to: [p[0], p[1]], from: p.length > 2 ? [p[2], p[3]] : [p[0], p[1]] } : null;
}

function km([aLat, aLng]: Point, [bLat, bLng]: Point) {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const CENTRE: Point = [51.5074, -0.1278];
const TIME: Record<string, string> = { morning: "0930", lunch: "1230", afternoon: "1400", dinner: "1800", evening: "1900" };
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** TfL plans only a few weeks ahead, so a trip further off uses the same weekday of a week it does know. */
function askDate(date?: string) {
  const today = new Date(), soon = new Date(today.getTime() + 21 * 24 * HOUR);
  let d = date ? new Date(date + "T12:00:00Z") : new Date(today.getTime() + 24 * HOUR);
  if (d < today && iso(d) !== iso(today)) return null;
  while (d > soon) d = new Date(d.getTime() - 7 * 24 * HOUR);
  return iso(d).replaceAll("-", "");
}

const station = (s: string) => s.replace(/\s+(Underground|DLR|Rail)?\s*Station$/i, "").replace(/\s*\(.*?\)/g, "").trim();

// What TfL is asked for when the reader told the planner how they like to get around.
const RAIL = ["tube", "dlr", "elizabeth-line", "overground", "national-rail"];
const MODES: Record<string, string[]> = { tube: RAIL, bus: ["bus"], boat: ["river-bus", ...RAIL] };

export async function leg(a: Slot, b: Slot, date?: string, travel: string[] = []): Promise<Leg | null> {
  const all = await loadPlaces();
  const from = points(a, all)?.from, to = points(b, all)?.to;
  if (!from || !to) return null;
  const far = km(from, to);
  if (km(CENTRE, from) > 32 || km(CENTRE, to) > 32) return null;
  if (far < 0.12) return { minutes: 1, how: "next door", map: "" };
  const onFoot = travel.includes("walk") ? 2 : 1.1; // km, in a straight line
  const map = `https://www.google.com/maps/dir/?api=1&origin=${from}&destination=${to}&travelmode=${far < onFoot ? "walking" : "transit"}`;
  if (far < onFoot) return { minutes: Math.max(2, Math.round((far * 1.3) / 0.078)), how: "on foot", map };

  const key = `ltg-leg:${from}>${to}:${b.slot}:${date ? new Date(date).getUTCDay() : ""}${travel.length ? `:${travel.join("+")}` : ""}`;
  const had = kept<Leg>(key, 21 * 24 * HOUR);
  if (had) return had;
  const day = askDate(date);
  if (!day) return null;
  const ask = `https://api.tfl.gov.uk/Journey/JourneyResults/${from}/to/${to}?date=${day}&time=${TIME[b.slot] ?? "1200"}`;
  const modes = [...new Set(travel.flatMap((t) => MODES[t] ?? []))];
  let res = await fetch(modes.length ? `${ask}&mode=${[...modes, "walking"].join(",")}` : ask);
  if (!res.ok && modes.length) res = await fetch(ask); // no such journey that way, so any way
  if (!res.ok) return null;
  const { journeys } = await res.json();
  if (!journeys?.length) return null;
  // A visitor finds a train easier than a bus and one ride easier than two, so either is worth a few minutes.
  // Somebody who ticked the Tube, bus or boat doesn't want half an hour on foot between two stops either.
  const allWalk = (j: any) => j.legs.every((l: any) => l.mode.id === "walking") && j.duration > 20 && modes.length > 0 && !travel.includes("walk");
  const cost = (j: any) => j.duration + (allWalk(j) ? 12 : 0) + (travel.includes("bus") ? 0 : 4) * j.legs.filter((l: any) => l.mode.id === "bus").length + 2 * j.legs.filter((l: any) => l.mode.id !== "walking").length;
  const best = [...journeys].sort((x: any, y: any) => cost(x) - cost(y))[0];
  const rides = best.legs.filter((l: any) => l.mode.id !== "walking");
  const NAME: Record<string, string> = { "elizabeth-line": "Elizabeth line", dlr: "DLR", overground: "Overground", "national-rail": "train", "river-bus": "river bus", "cable-car": "cable car", tram: "tram" };
  const line = (l: any) => {
    const n = l.routeOptions?.[0]?.name || "";
    if (l.mode.id === "tube") return `${n.replace(/ line$/i, "")} line`;
    if (l.mode.id === "bus") return `bus ${n}`;
    if (l.mode.id === "overground") return n && !/overground/i.test(n) ? `${n.replace(/ line$/i, "")} line` : "Overground";
    return NAME[l.mode.id] ?? l.mode.name;
  };
  const out: Leg = rides.length
    ? {
        minutes: best.duration,
        how: "by " + rides.map(line).join(", then "),
        steps: rides.map((l: any) => `${station(l.departurePoint.commonName)} to ${station(l.arrivalPoint.commonName)}`).join(", then "),
        map,
      }
    : { minutes: best.duration, how: "on foot", map };
  keep(key, out);
  return out;
}

/** The daytime forecast for each date it covers: about nine days ahead. */
export async function forecast(): Promise<Record<string, Weather>> {
  const key = "ltg-weather";
  const fresh = kept<Record<string, Weather>>(key, HOUR);
  if (fresh) return fresh;
  try {
    const res = await fetch("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=51.5074&lon=-0.1278");
    if (!res.ok) throw new Error(String(res.status));
    const series: any[] = (await res.json()).properties.timeseries;
    const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    const days: Record<string, { t: number[]; rain: number; wet: number; hours: number; symbols: string[] }> = {};
    for (const s of series) {
      const p = Object.fromEntries(local.formatToParts(new Date(s.time)).map((x) => [x.type, x.value]));
      const hour = +p.hour, date = `${p.year}-${p.month}-${p.day}`;
      const span = s.data.next_1_hours ? 1 : s.data.next_6_hours ? 6 : 0;
      // Hourly entries count from 9am to 9pm; six-hour ones when they start in that stretch (or at 6 or 7am).
      if (!span || hour > 20 || hour < (span === 6 ? 6 : 9)) continue;
      const d = (days[date] ??= { t: [], rain: 0, wet: 0, hours: 0, symbols: [] });
      const next = s.data.next_1_hours ?? s.data.next_6_hours;
      const mm = next.details.precipitation_amount ?? 0;
      d.t.push(s.data.instant.details.air_temperature);
      d.rain += mm;
      d.hours += span;
      if (span === 1 ? mm >= 0.2 : mm >= 0.6) d.wet += span === 1 ? 1 : Math.min(6, Math.ceil(mm / 0.6));
      d.symbols.push(next.summary.symbol_code.replace(/_(day|night|polartwilight)$/, ""));
    }
    const out: Record<string, Weather> = {};
    for (const [date, d] of Object.entries(days)) {
      if (d.hours < 5) continue;
      const wet = d.rain >= 2.5 || d.wet >= 3;
      const has = (re: RegExp) => d.symbols.filter((s) => re.test(s)).length / d.symbols.length;
      const words = has(/snow|sleet/) >= 0.3 ? "Snow or sleet about" : d.rain >= 8 ? "Heavy rain at times" : wet ? "Rain for some of the day" : d.rain >= 0.4 ? "A shower possible" : has(/clearsky|fair/) >= 0.5 ? "Sunny spells" : has(/fog/) >= 0.4 ? "Foggy" : has(/partlycloudy|clearsky|fair/) >= 0.5 ? "Some sun, some cloud" : "Dry and cloudy";
      out[date] = { high: Math.round(Math.max(...d.t)), low: Math.round(Math.min(...d.t)), rain: d.rain, wetHours: d.wet, wet, words };
    }
    keep(key, out);
    return out;
  } catch {
    return kept<Record<string, Weather>>(key, 12 * HOUR) ?? {};
  }
}

/** One all-day entry a day, listing that day's stops: the plan has parts of the day, not clock times. */
export function calendar(plan: { title?: string; days?: Day[] }, link: string): string | null {
  const days = (plan.days ?? []).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d.date ?? "") && d.slots?.length);
  if (!days.length) return null;
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  // Lines over 75 bytes are folded, counting bytes so an accent or £ is never split.
  const fold = (s: string) => {
    const enc = new TextEncoder();
    let out = "", n = 0;
    for (const c of s) {
      const b = enc.encode(c).length;
      if (n + b > 73) { out += "\r\n "; n = 1; }
      out += c;
      n += b;
    }
    return out;
  };
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const id = link.match(/id=([a-f0-9]+)/i)?.[1] ?? "plan";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//London Travel Geek//My Trip//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const d of days) {
    const next = iso(new Date(new Date(d.date + "T12:00:00Z").getTime() + 24 * HOUR));
    lines.push(
      "BEGIN:VEVENT", `UID:${id}-day${d.n}@londontravelgeek.co.uk`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d.date!.replaceAll("-", "")}`, `DTEND;VALUE=DATE:${next.replaceAll("-", "")}`,
      `SUMMARY:${esc(`London day ${d.n}: ${d.slots!.filter((s) => s.kind !== "food").slice(0, 2).map((s) => s.title).join(", ")}`)}`,
      `DESCRIPTION:${esc([...d.slots!.map((s) => `${cap(s.slot)}: ${s.title}`), "", link].join("\n"))}`,
      `URL:${link}`, "TRANSP:TRANSPARENT", "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
