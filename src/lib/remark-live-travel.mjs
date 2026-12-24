// Puts the live travel panel (LiveTravel.astro) into a guide's "Getting there" section at build time.
//
// The panel's stations come from src/data/guide-stations.json (scripts/map-guide-stations.mjs), so a guide
// carries no markup for it. Only the shell is built here; the reader's browser asks TfL for what is live.
// `<div data-lift-status></div>` in a guide becomes the list of every lift out of service now, and
// `<div data-thames-level></div>` the river level at Tower Pier.
import fs from "node:fs";
import path from "node:path";

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const { stations } = read("tfl-stations.json");
const guides = read("guide-stations.json");
const byKey = new Map(stations.map((s) => [s.hub ?? s.ids[0], s]));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const HEADING = /^(getting there|how to get there|getting here|getting to)\b/i;
const textOf = (n) => n.value ?? (n.children ?? []).map(textOf).join("");
const CREDIT = `<a href="https://tfl.gov.uk/info-for/open-data-users/" rel="noopener">Powered by TfL Open Data</a>`;

function panel(list) {
  const name = (s) => esc(s.name.replace("St. ", "St "));
  const tabs = list.map((s, i) =>
    `<button type="button" role="tab" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-lt-tab="${i}">${name(s)}</button>`).join("");
  const data = esc(JSON.stringify(list.map((s) => ({ n: s.name.replace("St. ", "St "), ids: s.ids, hub: s.hub, at: [s.lat, s.lon] }))));
  return `<section class="live-travel" data-live-travel="${data}" aria-label="Live travel">` +
    `<header class="live-travel__head"><p class="live-travel__title"><span class="live-travel__pulse" aria-hidden="true"></span>Live now</p>` +
    (list.length > 1 ? `<div class="live-travel__tabs" role="tablist" aria-label="Station">${tabs}</div>` : `<p class="live-travel__one">${name(list[0])}</p>`) +
    `</header><div class="live-travel__body" role="tabpanel" data-lt-body><p class="live-travel__wait">Checking the next trains…</p></div>` +
    `<footer class="live-travel__foot"><span data-lt-time></span>${CREDIT}<a href="/tube-status/">All lines →</a></footer></section>`;
}

export default function remarkLiveTravel() {
  return (tree, file) => {
    const source = String(file?.path ?? file?.history?.[0] ?? "");
    const slug = path.basename(source, path.extname(source));
    for (const n of tree.children) {
      if (n.type === "html" && /^<div data-lift-status><\/div>$/.test((n.value ?? "").trim())) {
        n.value = `<section class="live-travel live-travel--lifts" data-lift-list aria-label="Lifts out of service now"><header class="live-travel__head"><p class="live-travel__title"><span class="live-travel__pulse" aria-hidden="true"></span>Lifts out of service now</p></header><div class="live-travel__body" data-lt-body aria-live="polite"><p class="live-travel__wait">Checking every station…</p></div><footer class="live-travel__foot"><span data-lt-time></span>${CREDIT}</footer></section>`;
      }
    }
    for (const n of tree.children) {
      if (n.type === "html" && /^<div data-thames-level><\/div>$/.test((n.value ?? "").trim())) {
        n.value = `<section class="live-travel live-travel--thames" data-thames-level-box aria-label="The Thames now"><header class="live-travel__head"><p class="live-travel__title"><span class="live-travel__pulse" aria-hidden="true"></span>The Thames now</p></header><div class="live-travel__body" data-lt-body><p class="live-travel__wait">Reading the gauge at Tower Pier…</p></div><footer class="live-travel__foot"><span data-lt-time></span><span>Environment Agency data, Open Government Licence</span></footer></section>`;
      }
    }
    const list = (guides[slug] ?? []).map((k) => byKey.get(k)).filter(Boolean);
    if (!list.length || !/content[\\/]articles[\\/]/.test(source)) return;
    const node = { type: "html", value: panel(list) };
    const at = tree.children.findIndex((n) => n.type === "heading" && n.depth <= 3 && HEADING.test(textOf(n)));
    if (at >= 0) {
      // After the section's opening paragraph, so the heading still leads into words.
      const next = tree.children[at + 1];
      tree.children.splice(next?.type === "paragraph" ? at + 2 : at + 1, 0, node);
    } else {
      tree.children.push(node);
    }
  };
}
