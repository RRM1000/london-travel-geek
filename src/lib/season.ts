// When a seasonal guide is worth showing, from data/seasonal-pages.json (MM-DD windows; a window may run over New Year).
import seasonalPages from "../../data/seasonal-pages.json";

export const seasonWindows = (slug: string): string[][] | null => {
  const rule = seasonalPages.rules.find((r) => new RegExp(r.match).test(slug));
  return rule && "windows" in rule ? (rule.windows as string[][]) : null;
};

const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const today = todayIso.slice(5);

export const inWindow = (windows: string[][], day = today) =>
  windows.some(([from, to]) => (from <= to ? day >= from && day <= to : day >= from || day <= to));

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** True for a "things to do in <month>" guide whose month ended in the last four months: next year's is too far off to suggest. */
export const monthJustGone = (slug: string): boolean => {
  const month = MONTHS.indexOf(slug.match(/-in-london-in-([a-z]+)$/)?.[1] ?? "");
  const ago = (Number(today.slice(0, 2)) - 1 - month + 12) % 12;
  return month >= 0 && ago >= 1 && ago <= 4;
};

const DAY = 864e5;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

// The site rebuilds on Mondays and Thursdays, so a season can end between two builds. Anything whose
// last day is this close carries that date in data-season-until, and the script at the end of BaseLayout
// takes it off the page in the reader's browser the day after, showing the next guide in its place.
const SOON = 10;

/** An MM-DD end as the next date it falls on, if that is close enough to matter before the next builds. */
export const endsSoon = (mmdd: string): string | undefined => {
  const year = Number(todayIso.slice(0, 4)) + (mmdd < today ? 1 : 0);
  const iso = `${year}-${mmdd}`;
  return daysBetween(todayIso, iso) <= SOON ? iso : undefined;
};

/** The last day of a seasonal guide's current season, if it ends within days. */
export const seasonEnds = (slug: string): string | undefined => {
  const current = seasonWindows(slug)?.find((w) => inWindow([w]));
  return current && endsSoon(current[1]);
};

/** True for a seasonal guide whose season finished in the last six months: this year's is over, next year's is far off. */
export const seasonOver = (slug: string): boolean => {
  const windows = seasonWindows(slug);
  if (!windows?.length || inWindow(windows)) return false;
  const year = Number(todayIso.slice(0, 4));
  return windows.some(([, to]) => daysBetween(`${year - (to >= today ? 1 : 0)}-${to}`, todayIso) <= 182);
};

/** True for a seasonal guide outside its season. A guide with no season is never out of it. */
export const outOfSeason = (slug: string): boolean => {
  const windows = seasonWindows(slug);
  return !!windows?.length && !inWindow(windows);
};
