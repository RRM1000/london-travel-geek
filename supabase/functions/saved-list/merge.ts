// What one saved item is, and how two copies of a list become one. Used by the site (src/scripts/saved.ts)
// and by the edge function, so both sides always agree. No imports: it runs in the browser, Deno and Node.
//
// Every item carries `t`, the time it was last saved or removed. The later of two copies wins, and a removed
// item stays as `gone`, or another device would bring it back.

export type SavedItem = {
  /** p: a place, s: a show or event, g: a guide or walk; then the name as a slug. */
  id: string;
  name: string;
  /** Always a page on our own site, so a stored list can never send a reader elsewhere. */
  url: string;
  where?: string;
  price?: string;
  /** A show's date, or the last day of a run, as YYYY-MM-DD. */
  on?: string;
  until?: string;
  t: number;
  gone?: true;
};

export const MAX_ITEMS = 300;
const MAX_STORED = 600;

const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function cleanItem(v: unknown, now: number): SavedItem | null {
  if (!v || typeof v !== "object") return null;
  const x = v as Record<string, unknown>;
  const id = str(x.id, 160);
  const name = str(x.name, 160);
  const url = str(x.url, 400);
  if (!/^[psg]:[\p{L}\p{N}-]+$/u.test(id) || !name || !/^\/(?![/\\])[^\s\\]*$/.test(url)) return null;
  const t = Number(x.t);
  if (!Number.isFinite(t) || t <= 0) return null;
  const item: SavedItem = { id, name, url, t: Math.min(Math.round(t), now) };
  const where = str(x.where, 160), price = str(x.price, 80), on = day(x.on), until = day(x.until);
  if (where) item.where = where;
  if (price) item.price = price;
  if (on) item.on = on;
  if (until) item.until = until;
  if (x.gone === true) item.gone = true;
  return item;
}

export const cleanItems = (v: unknown, now = Date.now()): SavedItem[] =>
  (Array.isArray(v) ? v : []).slice(0, MAX_STORED).map((i) => cleanItem(i, now)).filter((i): i is SavedItem => !!i);

export function merge(...lists: SavedItem[][]): SavedItem[] {
  const by = new Map<string, SavedItem>();
  for (const list of lists) {
    for (const item of list) {
      const have = by.get(item.id);
      if (!have || item.t > have.t || (item.t === have.t && item.gone && !have.gone)) by.set(item.id, item);
    }
  }
  const all = [...by.values()].sort((a, b) => b.t - a.t);
  const kept = all.filter((i) => !i.gone).slice(0, MAX_ITEMS);
  return [...kept, ...all.filter((i) => i.gone).slice(0, MAX_STORED - kept.length)];
}

export const live = (items: SavedItem[]) => items.filter((i) => !i.gone);

export const slug = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 120);
