// The "From your saved list" part of the trip planner form: a tick box for each thing saved on this device.
// What is ticked goes with the form's answers (PlannerForm.astro reads each box's data-item).
import { saved } from "./saved";
import { slug, type SavedItem } from "../../supabase/functions/saved-list/merge.ts";

const MOST = 40;   // the planner takes no more than this
const FIRST = 8;
const box = document.getElementById("planner-saved");
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
type Places = { at: Record<string, [number, number]>; names: Record<string, [number, number]> };
let places: Places = { at: {}, names: {} };
let open = false;

const el = (tag: string, cls = "", text = "") => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
function where(i: SavedItem) {
  const [, guide = "", anchor = ""] = /^\/articles\/([^/#]+)\/?(#.+)?$/.exec(i.url) ?? [];
  if (i.id[0] === "g") return places.at[guide];
  if (i.id[0] === "s") return i.where ? places.names[slug(i.where)] : undefined;
  return places.at[guide + anchor] ?? places.names[i.id.slice(2)];
}

function draw() {
  if (!box) return;
  const off = new Set([...box.querySelectorAll<HTMLInputElement>("input:not(:checked)")].map((i) => i.value));
  const items = saved().filter((i) => !((i.until ?? i.on ?? "9") < today)).slice(0, MOST);
  box.querySelector<HTMLElement>("[data-none]")!.hidden = items.length > 0;
  box.querySelector<HTMLElement>("[data-some]")!.hidden = !items.length;
  const list = box.querySelector("[data-list]")!;
  list.replaceChildren(...items.map((i, k) => {
    const { t: _t, gone: _g, price: _p, ...rest } = i;
    const at = where(i);
    const label = el("label", "planner__chip planner__chip--saved");
    label.hidden = k >= FIRST && !open;
    const input = el("input") as HTMLInputElement;
    input.type = "checkbox";
    input.name = "saved";
    input.value = i.id;
    input.checked = !off.has(i.id);
    input.dataset.item = JSON.stringify(at ? { ...rest, at } : rest);
    const words = el("span", "", i.name);
    if (i.where) words.append(el("small", "", i.where));
    label.append(input, words);
    return label;
  }));
  const more = box.querySelector<HTMLButtonElement>("[data-more]")!;
  more.hidden = items.length <= FIRST || open;
  more.textContent = `Show all ${items.length}`;
  const all = box.querySelector<HTMLButtonElement>("[data-all]")!;
  all.hidden = items.length < 3;
  all.textContent = list.querySelector("input:checked") ? "Untick all" : "Tick all";
}

if (box) {
  draw();
  box.querySelector("[data-more]")!.addEventListener("click", () => { open = true; draw(); });
  box.querySelector("[data-all]")!.addEventListener("click", () => {
    const inputs = [...box.querySelectorAll<HTMLInputElement>("input")];
    const on = !inputs.some((i) => i.checked);
    inputs.forEach((i) => { i.checked = on; });
    draw();
  });
  box.addEventListener("change", draw);
  document.addEventListener("ltg:saved", draw);
  // Where each one is, so a place the planner doesn't hold can still be put beside the nearest day.
  if (saved().length) fetch("/saved-places.json").then((r) => r.json()).then((p) => { places = p; draw(); }).catch(() => {});
}
