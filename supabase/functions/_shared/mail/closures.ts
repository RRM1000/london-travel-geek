// Is a sight closed on a given date? Reads one attractions row (hours, closed_days, closed_dates, seasonal) and a
// date. The free-text rules are the itinerary engine's (_shared/itinerary/engine.ts closedSpec and availability),
// copied because the engine does not export them and must not be edited from here. Also the UK bank holidays and the
// "first working day of the month" the Ceremony of the Keys release rule needs.
import { MONTHS, WD_FULL, addDays, parseISO, weekdayOf } from "./dates.ts";

const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => y * 10000 + m * 100 + d;
const isoNum = (iso: string) => { const p = parseISO(iso)!; return ymd(p.y, p.m, p.d); };
const monthNum = (s: string): number => {
  const k = s.toLowerCase().slice(0, 3);
  const i = MONTHS.findIndex((m) => m.toLowerCase().startsWith(k));
  return i < 0 ? 0 : i + 1;
};

// England and Wales bank holidays. The first set is the engine's; the rest extend it for the Ceremony of the Keys dates.
export const BANK_HOLIDAYS = new Set([
  20261225, 20261228, 20270101, 20270326, 20270329, 20270503, 20270531, 20270830, 20271227, 20271228,
  20280103, 20280414, 20280417, 20280501, 20280529, 20280828,
]);
const GOOD_FRIDAYS = new Set([20270326, 20280414]);
export const isBankHoliday = (iso: string) => BANK_HOLIDAYS.has(isoNum(iso));

/** The first Monday-to-Friday of a month that is not a bank holiday. month is 1-12. */
export function firstWorkingDay(year: number, month: number): string {
  for (let d = 1; d <= 10; d++) {
    const iso = `${year}-${pad(month)}-${pad(d)}`;
    const wd = weekdayOf(iso);
    if (wd !== 0 && wd !== 6 && !isBankHoliday(iso)) return iso;
  }
  return `${year}-${pad(month)}-01`;
}

function isRemembranceSunday(n: number): boolean {
  const y = Math.floor(n / 10000);
  if (Math.floor((n % 10000) / 100) !== 11) return false;
  const first = new Date(Date.UTC(y, 10, 1)).getUTCDay();
  const secondSunday = 1 + ((7 - first) % 7) + 7;
  return n % 100 === secondSunday;
}

/** Does one free-text closure ("24-26 December", "bank holidays", "throughout January") cover this date? null = unreadable. */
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

/** Why this attractions row is shut on this date, in a few words ("closed Mondays"), or null when it is open or unknown.
 *  Only a closure the data states counts; missing hours say nothing. */
// deno-lint-ignore no-explicit-any
export function closedReason(a: any, iso: string): string | null {
  const wd = weekdayOf(iso);
  const md = iso.slice(5);
  if (md === "12-25") {
    const outdoorFree = !!a.free && a.indoor === "no" && ["park", "walk", "landmark", "garden"].includes(a.kind);
    return outdoorFree ? null : "closed on Christmas Day";
  }
  const closedWd = new Set<number>();
  for (const d of a.closed_days ?? []) { const i = WD_FULL.indexOf(d); if (i >= 0) closedWd.add(i); }
  for (let i = 0; i < 7; i++) if (a.hours && a.hours[WD[i]] === "closed") closedWd.add(i);
  if (closedWd.has(wd)) return `closed on ${WD_FULL[wd]}s`;
  for (const spec of a.closed_dates ?? []) if (closedSpec(String(spec), iso) === true) return "closed on that date";
  const seasonal = String(a.seasonal ?? "").toLowerCase();
  if (seasonal) {
    const p = parseISO(iso)!, n = isoNum(iso);
    const range = /open\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?\s+to\s+(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/.exec(seasonal);
    const thr = /closed throughout\s+([a-z]+)/.exec(seasonal);
    if (range) {
      const m1 = monthNum(range[2]), m2 = monthNum(range[5]);
      const y2 = range[6] ? +range[6] : p.y, y1 = range[3] ? +range[3] : (m1 > m2 ? y2 - 1 : y2);
      if (n < ymd(y1, m1, +range[1]) || n > ymd(y2, m2, +range[4])) return "closed out of season";
    } else if (thr && monthNum(thr[1]) === p.m) return `closed throughout ${MONTHS[p.m - 1]}`;
  }
  return null;
}
