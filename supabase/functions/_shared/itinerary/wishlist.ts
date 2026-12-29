// The reader's saved list (src/scripts/saved.ts) as the planner sees it: which of our places, shows, hotels
// and walks each saved item is. Matching is by name; anything not matched is still listed under the plan.
import type { SavedPick } from "./types.ts";

export const norm = (s: unknown) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "")
    .replace(/\bthe\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** The one entry this name means: an exact match first, else the only one that contains it word for word. */
export function byName<T>(name: string, list: T[], nameOf: (x: T) => string): T | null {
  for (const n of [norm(name), norm(name.split(/,| at the | at /)[0])]) {
    if (!n) continue;
    const exact = list.filter((x) => norm(nameOf(x)) === n);
    if (exact.length) return exact[0];
  }
  const n = norm(name);
  if (n.length < 8) return null;
  const near = list.filter((x) => {
    const m = norm(nameOf(x));
    if (m.length < 8) return false;
    return ` ${m} `.includes(` ${n} `) || ` ${n} `.includes(` ${m} `);
  });
  return near.length === 1 ? near[0] : null;
}

export const guideOf = (i: SavedPick) => /^\/articles\/([^/#?]+)/.exec(i.url)?.[1] ?? "";
export const kindOf = (i: SavedPick) => i.id[0] as "p" | "s" | "g";
