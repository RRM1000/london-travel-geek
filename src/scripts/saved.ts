// Save buttons, on every page. A reader's list lives in this browser; once they have opened the link we
// emailed them it is also kept in step with the saved-list function. The list page is scripts/my-list.ts.
//
// A button is <button class="save-btn" data-save="Name"> with data-save-kind p (a place, the default),
// g (this guide) or s (a What's On row). The rest is read from the card or row around it.
import { live, merge, slug, type SavedItem } from "../../supabase/functions/saved-list/merge.ts";

const ITEMS = "ltg-saved";
const LINK = "ltg-saved-link";
export const API = import.meta.env.DEV
  ? "/__saved-list"
  : "https://edaiinwgjnqdthjanmrd.supabase.co/functions/v1/saved-list";

type Link = { key: string; view: string; dirty?: boolean };
let memory: SavedItem[] = []; // when the browser blocks storage, saves last for the page

const read = <T>(k: string): T | null => {
  try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; }
};
const write = (k: string, v: unknown) => {
  try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
};

export const all = (): SavedItem[] => {
  const v = read<SavedItem[]>(ITEMS);
  return Array.isArray(v) ? v : memory;
};
export const saved = () => live(all());
export const link = () => read<Link>(LINK);
export const setLink = (l: Link | null) => write(LINK, l);

export function store(items: SavedItem[]) {
  memory = items;
  write(ITEMS, items);
  paint();
  document.dispatchEvent(new CustomEvent("ltg:saved"));
}

export async function api(route: string, body: unknown, keepalive = false) {
  const r = await fetch(`${API}/${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

let timer = 0;
export async function sync(keepalive = false) {
  clearTimeout(timer);
  timer = 0;
  const l = link();
  if (!l) return;
  const { status, data } = await api("sync", { key: l.key, items: all() }, keepalive);
  if (link()?.key !== l.key) return; // unlinked, or linked to another list, while we waited
  if (status === 404) { setLink(null); store(all()); return; } // deleted on another device
  if (!data.ok) throw new Error(`sync ${status}`);
  setLink({ key: l.key, view: data.view });
  store(merge(all(), data.items));
}
function changed() {
  const l = link();
  if (!l) return;
  setLink({ ...l, dirty: true }); // so a save lost to a dead signal goes up from the next page
  clearTimeout(timer);
  timer = window.setTimeout(() => sync().catch(() => {}), 700);
}

export function track(name: string, params: Record<string, unknown>) {
  const g = (window as any).gtag;
  if (typeof g === "function") g("event", name, params);
}

export function put(item: Omit<SavedItem, "t">) {
  store(merge(all(), [{ ...item, t: Date.now() }]));
  changed();
}
export function drop(id: string) {
  const have = all().find((i) => i.id === id);
  if (!have) return;
  store(merge(all(), [{ ...have, gone: true, t: Date.now() }]));
  changed();
}

/** The label under a card's cell, e.g. its "Price". */
const cell = (card: Element, ...labels: string[]) => {
  for (const c of card.querySelectorAll(".venue-card__cell")) {
    if (labels.includes(c.querySelector("dt")?.textContent ?? "")) return c.querySelector("dd")?.textContent ?? "";
  }
  return "";
};
const idOf = (b: HTMLElement) => {
  const venue = b.dataset.saveVenue;
  // A guide goes by its address, so a new title does not make it a new item.
  return `${b.dataset.saveKind ?? "p"}:${slug(b.dataset.saveId ?? b.dataset.save ?? "")}${venue ? `-${slug(venue)}` : ""}`;
};

function describe(b: HTMLElement): Omit<SavedItem, "t"> {
  const name = b.dataset.save ?? "";
  const kind = b.dataset.saveKind ?? "p";
  const base = { id: idOf(b), name };
  const path = location.pathname;
  if (kind === "g") return { ...base, url: path };
  if (kind === "s") {
    return {
      ...base, url: `/whats-on/?q=${encodeURIComponent(name)}`, where: b.dataset.saveVenue,
      price: b.closest(".wo__item")?.querySelector(".wo__price")?.textContent || undefined,
      on: b.dataset.saveOn, until: b.dataset.saveUntil,
    };
  }
  const card = b.closest(".venue-card");
  if (!card) return { ...base, url: `${path}#${b.closest("[id]")?.id ?? ""}`, where: b.dataset.saveWhere, price: b.dataset.savePrice };
  // The heading the card sits under, which is where the list should send them back to.
  let anchor = "";
  for (const h of document.querySelectorAll(".article__body :is(h2, h3, h4)[id]")) {
    if (!(h.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
    anchor = h.id;
  }
  return {
    ...base, url: `${path}${anchor ? `#${anchor}` : ""}`,
    where: cell(card, "Where", "Nearest station", "Address", "Starts") || undefined, price: cell(card, "Price") || undefined,
  };
}

/** Every button, and the count in the header, match the list. */
export function paint(root: ParentNode = document) {
  const items = saved();
  const ids = new Set(items.map((i) => i.id));
  for (const b of root.querySelectorAll<HTMLButtonElement>(".save-btn[data-save]")) {
    const on = ids.has(idOf(b));
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "Saved" : "Save";
    b.setAttribute("aria-label", `${on ? "Saved" : "Save"}: ${b.dataset.save}`);
  }
  for (const n of document.querySelectorAll<HTMLElement>("[data-saved-count]")) {
    n.textContent = String(items.length);
    n.hidden = !items.length;
  }
}

let toastTimer = 0;
export function toast(text: string, action?: { text: string; href?: string; run?: () => void }) {
  let box = document.querySelector<HTMLElement>(".save-toast");
  if (!box) {
    box = document.createElement("div");
    box.className = "save-toast";
    box.setAttribute("role", "status");
    document.body.append(box);
  }
  const words = document.createElement("span");
  words.textContent = text;
  box.replaceChildren(words);
  if (action) {
    const a = document.createElement(action.href ? "a" : "button");
    a.textContent = action.text;
    if (action.href) (a as HTMLAnchorElement).href = action.href;
    else a.addEventListener("click", () => { action.run?.(); box!.classList.remove("is-shown"); });
    box.append(a);
  }
  box.classList.add("is-shown");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => box!.classList.remove("is-shown"), 6000);
}

document.addEventListener("click", (e) => {
  const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>(".save-btn[data-save]");
  if (!b) return;
  const item = describe(b);
  if (b.getAttribute("aria-pressed") === "true") {
    drop(item.id);
    toast("Removed from your list.", { text: "Undo", run: () => put(item) });
    return;
  }
  put(item);
  track("save_item", { kind: item.id[0], label: item.name.slice(0, 80) }); // "label" is a dimension GA4 already reports
  const n = saved().length;
  if ((n === 3 || n % 10 === 0) && !link()) toast(`${n} saved, on this device only.`, { text: "Get it on your other devices", href: "/my-list/#email" });
  else toast("Saved to your list.", { text: "View my list", href: "/my-list/" });
});

paint();
// What's On redraws its rows as you filter, and those need their buttons matched too.
for (const list of document.querySelectorAll(".wo__results")) {
  new MutationObserver((records) => {
    if (records.some((r) => [...r.addedNodes].some((n) => n instanceof Element && n.matches(".wo__list, .wo__item")))) paint(list);
  }).observe(list, { childList: true, subtree: true });
}
window.addEventListener("storage", (e) => {
  if (e.key !== ITEMS && e.key !== LINK) return;
  paint();
  document.dispatchEvent(new CustomEvent("ltg:saved"));
});
window.addEventListener("pagehide", () => { if (timer) sync(true).catch(() => {}); });
if (link()?.dirty) sync().catch(() => {});
