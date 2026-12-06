// Date helpers for the mailer emails. Plain ISO "YYYY-MM-DD" strings in, plain strings out; no Deno or
// Node imports, so the preview runner can load this file under Node as well as the edge function.

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WD_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in London as YYYY-MM-DD. */
export function londonToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(now);
}

/** The hour (0-23) in London right now. */
export function londonHour(now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }).format(now);
  return Number(h) % 24;
}

export function parseISO(s?: string | null): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

export function addDays(iso: string, n: number): string {
  const p = parseISO(iso)!;
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** b minus a, in whole days. */
export function diffDays(a: string, b: string): number {
  const pa = parseISO(a)!, pb = parseISO(b)!;
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** 0 = Sunday. */
export function weekdayOf(iso: string): number {
  const p = parseISO(iso)!;
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}

export const dayMonth = (iso: string) => { const p = parseISO(iso)!; return `${p.d} ${MONTHS[p.m - 1]}`; };
/** "Tuesday 5 January" */
export const longDate = (iso: string) => `${WD_FULL[weekdayOf(iso)]} ${dayMonth(iso)}`;
/** "5 January 2027" */
export const fullDate = (iso: string) => `${dayMonth(iso)} ${parseISO(iso)!.y}`;

/** "5 to 7 January 2027", "30 January to 2 February 2027". */
export function dateRange(a: string, b: string): string {
  const pa = parseISO(a)!, pb = parseISO(b)!;
  if (a === b) return `${dayMonth(a)} ${pa.y}`;
  if (pa.y === pb.y && pa.m === pb.m) return `${pa.d} to ${pb.d} ${MONTHS[pb.m - 1]} ${pb.y}`;
  if (pa.y === pb.y) return `${dayMonth(a)} to ${dayMonth(b)} ${pb.y}`;
  return `${dayMonth(a)} ${pa.y} to ${dayMonth(b)} ${pb.y}`;
}

/** Every date from a to b inclusive. */
export function eachDay(a: string, b: string): string[] {
  const n = diffDays(a, b);
  return Array.from({ length: Math.max(0, n) + 1 }, (_, i) => addDays(a, i));
}

/** Postgres text-array literal, for `= any($1::text[])` with a plain string parameter. Works with pg and postgres.js. */
export function pgArray(xs: string[]): string {
  return `{${xs.map((x) => `"${String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
}
