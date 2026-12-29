// /my-list/: draws the saved list, its map, the emailed link and a shared list.
import { live, merge, type SavedItem } from "../../supabase/functions/saved-list/merge.ts";
import { all, api, drop, link, put, saved, setLink, store, sync, toast, track } from "./saved";
import { guideMap, type Point } from "./map-lib";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on: boolean) => { $(id).hidden = !on; };
const el = (tag: string, cls = "", text = "") => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const say = (text: string) => { $("ml-status").textContent = text; };
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

const viewKey = /^#v=([a-f0-9]{32})$/.exec(location.hash)?.[1];
let shared: SavedItem[] | null = null;
let notice = "";

const KINDS: [string, string][] = [["p", "Places"], ["s", "Shows and events"], ["g", "Guides and walks"]];

function when(i: SavedItem) {
  const last = i.until ?? i.on;
  if (!last) return "";
  if (last < today) return "The date you saved has passed";
  return i.until ? `Until ${day(i.until)}` : day(i.on!);
}

function row(i: SavedItem) {
  const li = el("li", "ml__item");
  const words = el("div");
  const a = el("a", "ml__name", i.name) as HTMLAnchorElement;
  a.href = i.url;
  words.append(a);
  const facts = [when(i), i.where, i.price].filter(Boolean).join(" · ");
  if (facts) words.append(el("p", "", facts));
  li.append(words);
  if (!shared) {
    const b = el("button", "ml__quiet", "Remove") as HTMLButtonElement;
    b.type = "button";
    b.setAttribute("aria-label", `Remove ${i.name}`);
    b.addEventListener("click", () => {
      const { t: _t, ...back } = i;
      drop(i.id);
      $("ml-title").focus();
      toast("Removed from your list.", { text: "Undo", run: () => put(back) });
    });
    li.append(b);
  }
  return li;
}

function draw() {
  const items = shared ?? saved();
  const linked = !!link();
  const n = items.length;
  document.title = shared ? "A shared London list | London Travel Geek" : document.title;
  if (shared) $("ml-title").textContent = "A shared London list";
  say(notice || (n ? `${n} saved.${shared || linked ? "" : " On this device only."}` : shared ? "This list is empty at the moment." : "Nothing saved yet."));
  const body = $("ml-body");
  body.replaceChildren();
  for (const [kind, title] of KINDS) {
    const group = items.filter((i) => i.id[0] === kind);
    if (!group.length) continue;
    if (kind === "s") group.sort((a, b) => (a.on ?? a.until ?? "").localeCompare(b.on ?? b.until ?? ""));
    const list = el("ul", "ml__list");
    list.append(...group.map(row));
    body.append(el("h2", "", title), list);
  }
  show("ml-shared", !!shared);
  show("ml-copy", !!shared && n > 0);
  show("ml-plan", !shared && n > 0);
  show("ml-actions", !shared && linked && n > 0);
  show("ml-empty", !shared && !n);
  show("email", !shared && !linked && n > 0);
  show("ml-manage", !shared && (linked || n > 0));
  show("ml-linked", linked);
  show("ml-unlink", linked);
  void drawMap(items);
}

// ---- the map -------------------------------------------------------------------------------------
type Places = { at: Record<string, [number, number]>; names: Record<string, [number, number]> };
let places: Promise<Places> | undefined;
let drawn = "";
let made: Promise<{ gl: any; map: any }> | undefined;
let markers: any[] = [];
let turn = 0;

async function drawMap(items: SavedItem[]) {
  const mine = ++turn;
  const box = $("ml-map");
  const wanted = items.filter((i) => i.id[0] !== "s");
  const hide = () => { box.hidden = true; $("ml-mapnote").hidden = true; drawn = ""; };
  if (!wanted.length) return hide();
  try {
    const p = await (places ??= fetch("/saved-places.json").then((r) => r.json()));
    if (mine !== turn) return;
    const pins = wanted.flatMap((i) => {
      const [, guide = "", anchor = ""] = /^\/articles\/([^/#]+)\/?(#.+)?$/.exec(i.url) ?? [];
      const at = i.id[0] === "g" ? p.at[guide] : p.at[guide + anchor] ?? p.names[i.id.slice(2)];
      return at ? [{ i, at: [at[1], at[0]] as Point }] : [];
    });
    if (!pins.length) return hide();
    const missing = wanted.filter((i) => i.id[0] === "p").length - pins.filter((x) => x.i.id[0] === "p").length;
    box.hidden = false;
    const note = $("ml-mapnote");
    note.hidden = !missing;
    note.textContent = `${missing} of your places ${missing === 1 ? "isn't" : "aren't"} on the map.`;
    const key = pins.map((x) => x.i.id).sort().join();
    if (key === drawn) return;
    drawn = key;
    const { gl, map } = await (made ??= guideMap(box, pins.map((x) => x.at), { maxZoom: 15 }));
    if (key !== drawn) return; // the list changed while the map loaded, and that call draws its own pins
    markers.forEach((m) => m.remove());
    const bounds = new gl.LngLatBounds();
    markers = pins.map(({ i, at }) => {
      bounds.extend(at);
      const pin = el("div", "gm-pin");
      pin.setAttribute("role", "button");
      pin.setAttribute("aria-label", i.name);
      pin.title = i.name;
      pin.append(el("span"));
      const card = el("div", "gm-card");
      card.append(el("strong", "", i.name));
      if (i.where) card.append(el("span", "gm-card__details", i.where));
      const links = el("div", "gm-card__links");
      for (const [text, href, out] of [
        ["Read about it", i.url, false],
        ["Directions", `https://www.google.com/maps/dir/?api=1&destination=${at[1]},${at[0]}`, true],
      ] as const) {
        const a = el("a", "", text) as HTMLAnchorElement;
        a.href = href;
        if (out) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
        links.append(a);
      }
      card.append(links);
      const popup = new gl.Popup({ className: "gm-popup", maxWidth: "17.5rem", offset: [0, -34], focusAfterOpen: false }).setDOMContent(card);
      return new gl.Marker({ element: pin, anchor: "bottom" }).setLngLat(at).setPopup(popup).addTo(map);
    });
    map.fitBounds(bounds, { padding: { top: 64, bottom: 44, left: 40, right: 52 }, maxZoom: 15, animate: false });
  } catch (e) {
    console.warn(e);
    hide();
    places = made = undefined;
  }
}

// ---- email, share, delete ------------------------------------------------------------------------
$<HTMLFormElement>("ml-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const form = ev.currentTarget as HTMLFormElement;
  const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
  const msg = $("ml-msg");
  const tell = (text: string, bad = false) => {
    msg.textContent = text;
    msg.hidden = false;
    msg.classList.toggle("ml__msg--bad", bad);
  };
  const email = field("email").value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return tell("Enter a valid email address.", true);
  const button = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
  button.disabled = true;
  try {
    const { data } = await api("email", { email, website: field("website").value, items: saved() });
    if (data.ok) {
      track("saved_list_email", { items: saved().length });
      if (field("weekend").checked && !import.meta.env.DEV) {
        void fetch(form.dataset.newsletter!, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, lists: ["weekend"], source: "my-list", consent: form.dataset.consent, website: "" }),
        }).catch(() => {});
      }
      tell("Sent. Open the link in the email on this device too, so it stays in step with the others. If it isn't there in a minute, look in spam.");
      if (import.meta.env.DEV) {
        const a = el("a", "", " Preview only: open the email") as HTMLAnchorElement;
        a.href = "/__saved-list/mail";
        a.target = "_blank";
        msg.append(a);
      }
      return;
    }
    tell(data.error === "email" ? "That email address doesn't look right."
      : data.error === "wait" ? "We have just sent a link to that address. Look in your inbox and spam, or try again later."
      : data.error === "busy" ? "We can't send any more emails today. Your list is safe in this browser, so please try again tomorrow."
      : "Something went wrong. Please try again in a minute.", true);
  } catch {
    tell("Something went wrong. Please try again in a minute.", true);
  } finally {
    button.disabled = false;
  }
});

$("ml-share").addEventListener("click", async () => {
  const url = `${location.origin}/my-list/#v=${link()?.view}`;
  track("saved_list_share", { items: saved().length });
  if (navigator.share) return void navigator.share({ title: "My London list", url }).catch(() => {});
  try {
    await navigator.clipboard.writeText(url);
    $("ml-share-note").textContent = "Link copied. Anyone who has it can see your list but not change it.";
  } catch {
    window.prompt("Copy this link:", url);
  }
});

const toOwnList = () => {
  history.replaceState(null, "", "/my-list/");
  location.reload();
};
// A link pasted into a tab that is already on this page changes only the hash.
window.addEventListener("hashchange", () => { if (/^#[kv]=/.test(location.hash)) location.reload(); });

$("ml-copy").addEventListener("click", () => {
  if (!shared) return;
  const now = Date.now();
  store(merge(all(), shared.map((i) => ({ ...i, t: now }))));
  if (link()) sync().catch(() => {});
  toOwnList();
});

$("ml-own").addEventListener("click", (e) => {
  e.preventDefault();
  toOwnList();
});

$("ml-unlink").addEventListener("click", () => {
  if (!confirm("Remove this list from this device? It stays on your others, and your emailed link still opens it.")) return;
  setLink(null);
  store([]);
});

$("ml-delete").addEventListener("click", async () => {
  const l = link();
  if (!confirm(l ? "Delete this list and your email address for good, on every device?" : "Delete everything you have saved?")) return;
  if (l) {
    try {
      const { status, data } = await api("delete", { key: l.key });
      if (!data.ok && status !== 404) throw new Error();
    } catch {
      toast("That didn't work. Please try again in a minute.");
      return;
    }
  }
  setLink(null);
  store([]);
});

// ---- opening the page ----------------------------------------------------------------------------
async function openLink(value: string) {
  const [key, batch] = value.split(".");
  const before = link();
  if (before?.key !== key && before && !confirm("This device already has a different list. Switch to the one in this link and add what is saved here to it?")) return;
  try {
    const { status, data } = await api("open", { key, batch });
    if (data.ok) {
      setLink({ key, view: data.view, dirty: true });
      store(merge(all(), data.items));
      await sync().catch(() => {});
      toast("Your list is on this device now.");
      return;
    }
    notice = status === 404 ? "That link's list has been deleted." : "We couldn't open that link. Please try it again in a minute.";
  } catch {
    notice = "We couldn't open that link. Please try it again in a minute.";
  }
}

async function start() {
  $("ml-title").tabIndex = -1;
  if (viewKey) {
    try {
      const { status, data } = await api("view", { view: viewKey });
      shared = data.ok ? live(data.items) : [];
      if (!data.ok) notice = status === 404 ? "This list has been deleted." : "We couldn't open this list. Please try again in a minute.";
    } catch {
      shared = [];
      notice = "We couldn't open this list. Please try again in a minute.";
    }
    return draw();
  }
  document.addEventListener("ltg:saved", () => { notice = ""; draw(); });
  const opened = (window as any).__savedKey as string | undefined;
  if (opened) await openLink(opened);
  draw();
  if (location.hash === "#email" && !$("email").hidden) {
    $("email").scrollIntoView();
    $<HTMLFormElement>("ml-form").querySelector<HTMLInputElement>("[name=email]")!.focus({ preventScroll: true });
  }
  if (!link()) return;
  if (!opened) sync().catch(() => {});
  // Back on this tab after saving something on another device.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync().catch(() => {}); });
}
void start();
