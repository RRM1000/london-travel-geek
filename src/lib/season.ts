// When a seasonal guide is worth showing, from data/seasonal-pages.json (MM-DD windows; a window may run over New Year).
import seasonalPages from "../../data/seasonal-pages.json";

export const seasonWindows = (slug: string): string[][] | null => {
  const rule = seasonalPages.rules.find((r) => new RegExp(r.match).test(slug));
  return rule && "windows" in rule ? (rule.windows as string[][]) : null;
};

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" }).slice(5);

export const inWindow = (windows: string[][], day = today) =>
  windows.some(([from, to]) => (from <= to ? day >= from && day <= to : day >= from || day <= to));

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** True for a "things to do in <month>" guide whose month ended in the last four months: next year's is too far off to suggest. */
export const monthJustGone = (slug: string): boolean => {
  const month = MONTHS.indexOf(slug.match(/-in-london-in-([a-z]+)$/)?.[1] ?? "");
  const ago = (Number(today.slice(0, 2)) - 1 - month + 12) % 12;
  return month >= 0 && ago >= 1 && ago <= 4;
};

/** True for a seasonal guide outside its season. A guide with no season is never out of it. */
export const outOfSeason = (slug: string): boolean => {
  const windows = seasonWindows(slug);
  return !!windows?.length && !inWindow(windows);
};
