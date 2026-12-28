// The saved list's rules, apart from where it is stored and how mail is sent, so the same code runs in the
// edge function (index.ts) and in the local preview (scripts/lib/saved-list-dev.mjs).
//
// There are no accounts. Whoever holds a list's private key can change it, and the key is only ever sent to
// the email address, never handed to the browser that typed the address: anyone can type anyone's email.
// The view key opens the same list read-only, for sharing.
//
//   POST /email  {email, items, website}  emails the private link. The items wait in a batch, and join the
//                                         list only when the link in that email is opened.
//   POST /open   {key, batch?}            the private link: {items, view}
//   POST /sync   {key, items}             merges a device's copy: {items, view}
//   POST /view   {view}                   a shared link: {items}
//   POST /delete {key}                    deletes the list and the email address with it
import { cleanItems, live, merge, type SavedItem } from "./merge.ts";

export type List = { id: number; email: string; key: string; view: string; items: SavedItem[]; version: number };
export interface Store {
  /** The list for an address, made if there isn't one. */
  forEmail(email: string): Promise<List>;
  byKey(key: string): Promise<List | null>;
  byView(view: string): Promise<List | null>;
  /** False when another device saved first (the version has moved on). */
  save(list: List, items: SavedItem[]): Promise<boolean>;
  addBatch(listId: number, items: SavedItem[]): Promise<string>;
  dropBatch(token: string): Promise<void>;
  batch(token: string, listId: number): Promise<SavedItem[] | null>;
  /** Emails sent since a time, to one list or to everyone. Each email is one batch. */
  sentSince(iso: string, listId?: number): Promise<number>;
  remove(listId: number): Promise<void>;
  tidy(): Promise<void>;
}
export interface Deps {
  store: Store;
  send(email: string, link: string, count: number): Promise<void>;
  site: string;
}
export type Reply = { status: number; body: Record<string, unknown> };

const KEY = /^[a-f0-9]{32}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const MIN = 60_000;
// Brevo's free plan sends 300 emails a day and the trip planner may use 200 of them.
const PER_DAY = 60;

const ok = (body: Record<string, unknown> = {}): Reply => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string): Reply => ({ status, body: { ok: false, error } });

async function mergeInto(store: Store, key: string, items: SavedItem[]): Promise<List | null> {
  for (let i = 0; i < 5; i++) {
    const list = await store.byKey(key);
    if (!list) return null;
    const merged = merge(list.items, items);
    if (await store.save(list, merged)) return { ...list, items: merged };
  }
  throw new Error("saved list: five clashing saves");
}

export async function handle(route: string, body: unknown, { store, send, site }: Deps): Promise<Reply> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const key = typeof b.key === "string" && KEY.test(b.key) ? b.key : "";

  if (route === "email") {
    if (b.website) return ok(); // honeypot
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!EMAIL.test(email)) return no(400, "email");
    const items = live(cleanItems(b.items));
    if (!items.length) return no(400, "empty");
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    if (await store.sentSince(ago(24 * 60 * MIN)) >= PER_DAY) return no(503, "busy");
    const list = await store.forEmail(email);
    if (await store.sentSince(ago(5 * MIN), list.id) >= 1) return no(429, "wait");
    if (await store.sentSince(ago(24 * 60 * MIN), list.id) >= 4) return no(429, "wait");
    const batch = await store.addBatch(list.id, items);
    try {
      // After the #, so the key never reaches a server log, an analytics page address or a referrer.
      await send(email, `${site}/my-list/#k=${list.key}.${batch}`, items.length);
    } catch (e) {
      console.error(String(e));
      await store.dropBatch(batch);
      return no(502, "send");
    }
    await store.tidy().catch((e) => console.error(String(e)));
    return ok();
  }

  if (route === "open" || route === "sync") {
    if (!key) return no(404, "not found");
    let items = route === "sync" ? cleanItems(b.items) : [];
    if (route === "open" && typeof b.batch === "string" && KEY.test(b.batch)) {
      const list = await store.byKey(key);
      if (list) items = await store.batch(b.batch, list.id) ?? [];
    }
    const list = await mergeInto(store, key, items);
    return list ? ok({ items: list.items, view: list.view }) : no(404, "not found");
  }

  if (route === "view") {
    const list = typeof b.view === "string" && KEY.test(b.view) ? await store.byView(b.view) : null;
    return list ? ok({ items: live(list.items) }) : no(404, "not found");
  }

  if (route === "delete") {
    const list = key ? await store.byKey(key) : null;
    if (!list) return no(404, "not found");
    await store.remove(list.id);
    return ok();
  }
  return no(404, "not found");
}
