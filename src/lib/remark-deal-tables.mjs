// Prints the deal pages' tables from data/food-deals/deals.json, so a deal that ends, or that
// the weekly check marks "changed", drops off every page at the next build, and a new deal
// appears without anyone editing an article.
//
// Three markers, each a paragraph of its own in an article:
//
//   {deals list=<key>}   one table. Its header is in data/food-deals/lists.json; its rows are
//                        the deals carrying show[<key>] (the cells as written, in order), then
//                        any deal of the list's type that no table shows yet (see DEFAULT).
//   {deals more=<type>}  every current deal of that type that no table shows, in a plain
//                        Restaurant / Deal / When / Condition and where table. Nothing when empty.
//   {deals today}        for each day of the week: that day's own deals, the several-weekday deals
//                        that include it, and the any-day picks from data/food-deals/best.json;
//                        a script shows today's (London time). Without JavaScript it links to the
//                        day-by-day tables.
//   {deals best}         one card per section of best.json, with its first three picks still live.
//   {deals ending}       the live deals whose end date falls in the week after the build. Nothing
//                        when none do.
//
// remarkAreaDeals (exported below) adds a "Food deals in <area>" table to each area guide.
//
// scripts/import-deal-rows.mjs made the show[] entries from the tables the pages used to carry.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { pageVenues } from "./remark-venue-deals.mjs";

// Resolved from this file when it runs from src/lib (astro.config.mjs); from the working
// directory when Vite has bundled it into a build chunk (the area guide page imports it), where
// "../../" no longer reaches the repo.
const HERE = new URL("../../", import.meta.url);
const ROOT = fs.existsSync(new URL("data/food-deals/deals.json", HERE)) ? HERE : pathToFileURL(`${process.cwd()}/`);
const DEALS = new URL("data/food-deals/deals.json", ROOT);
const LISTS = new URL("data/food-deals/lists.json", ROOT);
const BEST = new URL("data/food-deals/best.json", ROOT);

// The list a deal of each type joins when no table shows it. Types with no list here
// (set menus, bottomless, kids eat free...) print through {deals more=<type>} instead.
const HUB = "food-deals-london";
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DEFAULT = {
  "two-for-one": () => "two-for-one-deals-london#deals",
  "percent-off": () => `${HUB}#percentage-off-deals`,
  "discount-group": (d) => {
    const s = `${d.offer} ${d.conditions} ${d.name}`;
    return /student|unidays|totum/i.test(s) ? "student-discounts-london#deals"
      : /blue light/i.test(s) ? "restaurant-discount-cards-london#blue-light-card"
      : "restaurant-discount-cards-london#other-memberships";
  },
  "end-of-day": () => `${HUB}#end-of-day-reductions`,
  byo: () => `${HUB}#bring-your-own-bottle`,
  "app-reward": (d) => `${HUB}#${/\b(stamps?|points?|stars)\b/i.test(d.offer) ? "stamps-and-points" : "a-reward-for-joining"}`,
  birthday: () => "birthday-freebies-london#deals",
  "happy-hour": () => "happy-hour-london#every-happy-hour-at-a-glance",
  "day-deal": (d) => {
    if (!d.days) return null;
    const one = DAYS.find((day) => new RegExp(`^(every )?${day.slice(0, 3)}[a-z]*s?$`, "i").test((d.days ?? "").trim()));
    return `${HUB}#${one ?? "deals-that-run-on-several-weekdays"}`;
  },
};

// The page a {deals more=<type>} table sits on, so a deal for a venue that page already
// covers is not printed twice.
const MORE_PAGE = { "set-menu": "restaurant-deals-london", "pre-theatre": "restaurant-deals-london", "kids-eat-free": "kids-eat-free-london", bottomless: "bottomless-brunch-london", "all-you-can-eat": "all-you-can-eat-london" };
const norm = (s) => (s ?? "").toLowerCase().replace(/&amp;/g, "&").replace(/['’]/g, "").replace(/[^a-z0-9]/g, "");
const host = (u) => (u ?? "").replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0].toLowerCase();
const venue = (n) => norm(n.replace(/\s*\(.*\)\s*$/, ""));

let cache = { mtime: 0 };
function load() {
  let mtime;
  try { mtime = fs.statSync(DEALS).mtimeMs + fs.statSync(LISTS).mtimeMs + (fs.existsSync(BEST) ? fs.statSync(BEST).mtimeMs : 0); } catch { return null; }
  if (cache.mtime === mtime) return cache;
  const today = new Date().toISOString().slice(0, 10);
  const all = JSON.parse(fs.readFileSync(DEALS, "utf8"));
  const live = all.filter((d) => !d.recheck && (!d.endDate || d.endDate >= today));
  const lists = JSON.parse(fs.readFileSync(LISTS, "utf8"));
  const rows = new Map(Object.keys(lists).map((k) => [k, []]));
  const more = new Map();
  // What each page already shows, by venue name and by website, so a second record for a
  // venue (another branch, another drink) does not add a row the page has covered.
  const covered = new Map();
  const cover = (page, d) => {
    if (!covered.has(page)) covered.set(page, new Set());
    for (const k of [venue(d.name), host(d.sourceUrl), host(d.site)]) if (k) covered.get(page).add(k);
  };
  const isCovered = (page, d) => [venue(d.name), host(d.sourceUrl), host(d.site)].some((k) => k && covered.get(page)?.has(k));
  for (const d of live) {
    if (!d.show) continue;
    for (const [k, { pos, cells }] of Object.entries(d.show)) { rows.get(k)?.push({ pos, cells, until: d.endDate, days: d.days }); cover(k.split("#")[0], d); }
  }
  for (const d of live) {
    // A deal no table shows yet. Paid-card deals belong on the discount cards page only, and an
    // offer with no figure in it ("happy hour every day") says too little to print.
    if (d.show || d.card || d.origin === "page" || !/\d/.test(`${d.offer} ${d.price ?? ""}`)) continue;
    const key = DEFAULT[d.type]?.(d);
    const page = key && rows.has(key) ? key.split("#")[0] : MORE_PAGE[d.type];
    if (!page || isCovered(page, d)) continue;
    cover(page, d);
    if (key && rows.has(key)) rows.get(key).push({ pos: Infinity, deal: d, until: d.endDate });
    else more.set(d.type, [...(more.get(d.type) ?? []), d]);
  }
  for (const r of rows.values()) r.sort((a, b) => a.pos - b.pos || (a.deal?.name ?? "").localeCompare(b.deal?.name ?? ""));
  for (const r of more.values()) r.sort((a, b) => a.name.localeCompare(b.name));
  const best = fs.existsSync(BEST) ? JSON.parse(fs.readFileSync(BEST, "utf8")) : { anyDay: [], sections: [] };
  cache = { mtime, lists, rows, more, live, best };
  return cache;
}

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
const when = (d) => [d.days, d.times, d.endDate ? `until ${new Date(d.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""].filter(Boolean).join(", ");
// "all" -> "All branches"; "Café Murano (branch not specified)" says nothing, so goes.
const branches = (b) => {
  if (!b || /not specified|unknown/i.test(b)) return "";
  const s = b.replace(/^all\b/i, "All branches");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const where = (d) => [d.conditions, branches(d.branches)].filter(Boolean).map((s) => s.replace(/\.$/, "")).join(". ");
const offer = (d) => {
  const amount = d.price?.match(/£\d+(\.\d\d)?/)?.[0];
  return d.price && d.price.length <= 28 && !(amount && d.offer.includes(amount)) ? `${d.offer.replace(/\.$/, "")} (${d.price})` : d.offer.replace(/\.$/, "");
};
// "Ayllu (Twixmas 5-course set menu)" prints as Ayllu: the offer cell says what it is.
const nameCell = (d) => {
  const name = d.name.replace(/\s*\(.*\)\s*$/, "");
  return d.sourceUrl ?? d.site ? `[${name}](${d.sourceUrl ?? d.site})` : name;
};

// A deal's row for a table it was never written into, column by column from the header.
function cellsFor(d, header) {
  const hasWhen = header.some((h) => /^(when|times|serving times)$/i.test(h));
  return header.map((h) => {
    if (/^(restaurant|where|venue|chain|hotel or pub)$/i.test(h)) return nameCell(d);
    if (/^(when|times|serving times)$/i.test(h)) return when(d) || "—";
    if (/^condition/i.test(h)) return where(d) || "—";
    if (/^(offer|deal|what you get|what you earn|corkage|set lunch)$/i.test(h)) return hasWhen || !when(d) ? offer(d) : `${offer(d)}, ${when(d)}`;
    return "—";
  });
}

function table(header, rows) {
  const md = [`| ${header.map(esc).join(" | ")} |`, `| ${header.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");
  return fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }).children;
}

function list(data, key) {
  const l = data.lists[key];
  const rows = data.rows.get(key) ?? [];
  if (!l || !rows.length) return [];
  // A dated deal's row carries {until=}: remark-until hides it in the reader's browser the
  // day after it ends, without waiting for the next build.
  return table(l.header, rows.map((r) => {
    const cells = [...(r.cells ?? cellsFor(r.deal, l.header))];
    if (r.until) cells[cells.length - 1] += ` {until=${r.until}}`;
    return cells;
  }));
}

// "set-menu,pre-theatre" and an optional heading, printed only when there are rows.
function more(data, types, heading) {
  const deals = types.split(",").flatMap((t) => data.more.get(t) ?? []).sort((a, b) => a.name.localeCompare(b.name));
  if (!deals.length) return [];
  const header = ["Restaurant", "Deal", "When", "Condition and where"];
  const head = heading ? [{ type: "heading", depth: 2, children: [{ type: "text", value: heading }] }] : [];
  return [...head, ...table(header, deals.map((d) => {
    const cells = cellsFor(d, header);
    if (d.endDate) cells[cells.length - 1] += ` {until=${d.endDate}}`;
    return cells;
  }))];
}

const html = (value) => ({ type: "html", value });

// A hand-picked deal from best.json, if it is still live: matched by name, then type, then a
// word of its offer. An ended or recheck-flagged deal is not in data.live, so the next pick shows.
const findPick = (data, p) => data.live.find((d) => d.name === p.name && (!p.type || d.type === p.type)
  && (!p.offer || `${d.offer} ${d.price ?? ""} ${d.conditions ?? ""}`.includes(p.offer)));
const pickName = (d, p) => {
  const name = p.label ?? d.name.replace(/\s*\(.*\)\s*$/, "");
  return d.sourceUrl ?? d.site ? `[${name}](${d.sourceUrl ?? d.site})` : name;
};
const escHtml = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// "Mon–Wed", "Monday to Friday": true when the range takes in this day. A dated range
// ("Mon 7 – Thu 10 Dec") is a one-off and stays in its table only.
const ABBR = DAYS.map((d) => d.slice(0, 3));
function runsOn(days, day) {
  const m = (days ?? "").match(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*(?:–|-|to)\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i);
  if (!m) return false;
  const [a, b, i] = [ABBR.indexOf(m[1].toLowerCase()), ABBR.indexOf(m[2].toLowerCase()), DAYS.indexOf(day)];
  return a <= b ? i >= a && i <= b : i >= a || i <= b;
}

const TODAY_MAX = 10; // rows a day shows before the any-day picks stop; at least three of those always show

function today(data) {
  // The date line is filled in the reader's browser, so "today" is always their today, never the build's.
  const out = [html(`<div class="deals-today" data-deals-today><p class="deals-today__fallback"><a href="/articles/${HUB}/#deals-by-day-of-the-week">Deals for every day of the week</a></p><p class="deals-today__when" data-deals-today-when hidden>📅 Deals running on <strong data-deals-today-date></strong> (London time). <a href="#deals-by-day-of-the-week">See another day →</a></p>`)];
  const dayHeader = data.lists[`${HUB}#monday`]?.header ?? ["Restaurant", "Deal", "Condition and where"];
  const several = data.rows.get(`${HUB}#deals-that-run-on-several-weekdays`) ?? [];
  const anyDay = (data.best.anyDay ?? []).map((p) => [p, findPick(data, p)]).filter(([, d]) => d);
  const withUntil = (cells, until) => { const c = [...cells]; if (until) c[c.length - 1] += ` {until=${until}}`; return c; };
  for (const day of DAYS) {
    const Day = day[0].toUpperCase() + day.slice(1);
    // That day's own deals, then the deals that run across a few weekdays including it.
    const own = (data.rows.get(`${HUB}#${day}`) ?? []).map((r) => withUntil(r.cells ?? cellsFor(r.deal, dayHeader), r.until));
    const span = several.filter((r) => runsOn(r.days ?? r.deal?.days, day)).map((r) => {
      const c = r.cells ?? cellsFor(r.deal, ["Restaurant", "Deal", "When", "Condition and where"]);
      return withUntil([c[0], c[1], c.slice(2).filter((x) => x && x !== "—").join(". ")], r.until);
    });
    const dated = [...own, ...span];
    const extra = anyDay.slice(0, Math.max(3, TODAY_MAX - dated.length)).map(([p, d]) => withUntil([pickName(d, p), p.text, p.when], d.endDate));
    out.push(html(`<div class="deals-today__day" data-day="${day}" hidden>`));
    if (dated.length) out.push(html(`<p class="deals-today__label">On ${Day}s</p>`), ...table(dayHeader, dated));
    if (extra.length) out.push(html(`<p class="deals-today__label">Every day</p>`), ...table(["Restaurant", "Deal", "When"], extra));
    out.push(html(`</div>`));
  }
  out.push(html(`</div>`));
  out.push(html(`<script>(()=>{const now=new Date();const d=new Intl.DateTimeFormat("en-GB",{weekday:"long",timeZone:"Europe/London"}).format(now).toLowerCase();const full=new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"Europe/London"}).format(now).replace(",","");const box=document.querySelector("[data-deals-today]");const day=box&&box.querySelector('[data-day="'+d+'"]');if(!day)return;day.hidden=false;box.querySelector("[data-deals-today-date]").textContent=full;box.querySelector("[data-deals-today-when]").hidden=false;box.querySelector(".deals-today__fallback").hidden=true;})();</script>`));
  return out;
}

// One card per section of best.json: its three best live deals and a link to the full page.
// Up to five go into the HTML; CSS shows the first three, so when a dated one is removed in the
// reader's browser (data-until, see remark-until) the next one moves up.
function best(data) {
  const cards = (data.best.sections ?? []).map((s) => {
    const items = s.picks.map((p) => [p, findPick(data, p)]).filter(([, d]) => d).slice(0, 5);
    if (!items.length) return "";
    const lis = items.map(([p, d]) => `<li${d.endDate ? ` data-until="${d.endDate}"` : ""}><strong>${escHtml(p.label ?? d.name.replace(/\s*\(.*\)\s*$/, ""))}</strong><span class="deal-card__offer">${escHtml(p.text)}</span><span class="deal-card__when">${escHtml(p.when)}</span></li>`).join("");
    return `<section class="deal-card"><h3 class="deal-card__title"><span class="deal-card__icon" aria-hidden="true">${s.emoji}</span><a href="${escHtml(s.href)}">${escHtml(s.title)}</a></h3><ul class="deal-card__list">${lis}</ul><a class="deal-card__more" href="${escHtml(s.href)}">${escHtml(s.more)} →</a></section>`;
  }).join("");
  return cards ? [html(`<div class="deal-grid">${cards}</div>`)] : [];
}

// The live deals that end within the next week of the build, soonest first. The wrapper carries
// the last end date, so remark-until's script removes the whole strip once every row has ended.
const ENDING_DAYS = 7;
const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" }).replace(",", "");
function ending(data) {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + ENDING_DAYS * 864e5).toISOString().slice(0, 10);
  const seen = new Set();
  const deals = data.live
    .filter((d) => d.endDate && d.endDate >= from && d.endDate <= to && !d.card && d.origin !== "page" && /\d/.test(`${d.offer} ${d.price ?? ""}`))
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name))
    .filter((d) => !seen.has(venue(d.name)) && seen.add(venue(d.name)));
  if (!deals.length) return [];
  const last = deals.at(-1).endDate;
  return [
    html(`<div class="deals-ending" data-until="${last}"><p class="deals-today__label">⏳ Ending soon</p>`),
    ...table(["Restaurant", "Last day", "Deal"], deals.map((d) => [nameCell(d), longDate(d.endDate), `${offer(d)} {until=${d.endDate}}`])),
    html(`</div>`),
  ];
}

// AREA GUIDES. A "Food deals in <area>" table at the end of the guide's "Where to eat and drink"
// section, from the same live deals as the deal pages. A deal belongs to an area when its branch
// text names a neighbourhood the Restaurants v2 sheet files under that guide, or when it is the
// sheet row's own deal (by slug) and names no other place. Membership offers (apps, birthday
// rewards, discount cards) are left to the deal pages. One deal per restaurant, at most six;
// under two, nothing prints.
const SNAPSHOT = new URL("data/snapshot-restaurants-v2.json", ROOT);
const AREA_MAX = 6;
const AREA_SKIP = new Set(["app-reward", "birthday", "discount-group"]);
// Which deal a restaurant shows when it has several: the walk-in offers first.
const AREA_RANK = ["happy-hour", "two-for-one", "set-menu", "pre-theatre", "day-deal", "percent-off", "all-you-can-eat", "bottomless", "kids-eat-free", "byo", "end-of-day", "meal-deal", "other"];
// Walk-in offers first, then deals that say when they run, then by name.
const areaRank = (d) => { const i = AREA_RANK.indexOf(d.type); return i === -1 ? AREA_RANK.length : i; };
// A limited-time offer (it has a start and an end date) goes before a standing one.
const limited = (d) => !!(d.startDate && d.endDate);
const areaOrder = (a, b) => limited(b) - limited(a) || areaRank(a) - areaRank(b) || !when(a) - !when(b) || a.name.localeCompare(b.name);
const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)(uary|ruary|ch|il|e|y|ust|tember|ober|ember)?\b/i;
let places = null;
function areaIndex() {
  if (places) return places;
  const snap = fs.existsSync(SNAPSHOT) ? JSON.parse(fs.readFileSync(SNAPSHOT, "utf8")) : [];
  const guideBySlug = new Map(snap.map((r) => [r.Slug, r["Area Guide"]]));
  // A neighbourhood belongs to the guide that holds at least 60% of the sheet's rows there.
  const tally = new Map();
  for (const r of snap) {
    const n = r.Neighbourhood?.trim().toLowerCase();
    const g = r["Area Guide"];
    if (!n || !g) continue;
    const t = tally.get(n) ?? {};
    t[g] = (t[g] ?? 0) + 1;
    tally.set(n, t);
  }
  const hoods = [];
  for (const [n, t] of tally) {
    const [g, c] = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
    if (c / Object.values(t).reduce((a, b) => a + b) >= 0.6) hoods.push([n, g]);
  }
  // Longest first, so "South Kensington" is taken before "Kensington" can match inside it.
  hoods.sort((a, b) => b[0].length - a[0].length);
  const rx = hoods.map(([n, g]) => [new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]")}\\b`, "gi"), g]);
  places = { guideBySlug, rx };
  return places;
}
function guidesNamed(text) {
  let t = text ?? "";
  const out = new Set();
  for (const [re, g] of areaIndex().rx) {
    re.lastIndex = 0;
    if (re.test(t)) { out.add(g); t = t.replace(re, " "); }
  }
  return out;
}
function areaDeals(data, guide) {
  const { guideBySlug } = areaIndex();
  const pick = new Map();
  for (const d of data.live) {
    if (d.card || d.origin === "page" || AREA_SKIP.has(d.type) || !/\d/.test(`${d.offer} ${d.price ?? ""}`)) continue;
    const named = guidesNamed(`${d.area ?? ""} ${d.branches ?? ""}`);
    const here = named.has(guide)
      || (guideBySlug.get(d.slug) === guide && !named.size && !/selected|some|participating|specific/i.test(d.branches ?? ""));
    // A dated run ("26 to 30 December") is a one-off for the deal pages; a record named for
    // another branch ("Market Halls Victoria") belongs to that branch's area.
    if (!here || MONTH.test(d.days ?? "") || [...guidesNamed(d.name)].some((g) => g !== guide)) continue;
    const k = host(d.site) || host(d.sourceUrl) || venue(d.name);
    const cur = pick.get(k);
    if (!cur || areaOrder(d, cur) < 0) pick.set(k, d);
  }
  return [...pick.values()].sort(areaOrder).slice(0, AREA_MAX);
}

export function remarkAreaDeals() {
  return (tree, file) => {
    const path = String(file.history?.[0] ?? file.path ?? "");
    const guide = path.match(/([a-z0-9-]+-area-guide)\.md$/)?.[1];
    if (!guide) return;
    const data = load();
    if (!data) return;
    const deals = areaDeals(data, guide);
    if (deals.length < 2) return;
    const kids = tree.children;
    const start = kids.findIndex((n) => n.type === "heading" && n.depth === 2 && /^where to eat and drink/i.test(textOf(n).trim()));
    if (start === -1) return;
    let end = kids.findIndex((n, i) => i > start && n.type === "heading" && n.depth <= 2);
    if (end === -1) end = kids.length;
    const area = file.data?.astro?.frontmatter?.area?.name ?? "this area";
    // The long column last, or it renders one character wide on a phone.
    const header = ["Restaurant", "When", "Deal"];
    kids.splice(end, 0,
      { type: "heading", depth: 3, children: [{ type: "text", value: `Food deals in ${area}` }] },
      ...table(header, deals.map((d) => {
        const c = cellsFor(d, header);
        c[0] = nameCell(d); // the header is "Pub" or "Bar" on some guides, which cellsFor doesn't know
        c[1] = c[1].charAt(0).toUpperCase() + c[1].slice(1);
        if (d.endDate) c[c.length - 1] += ` {until=${d.endDate}}`;
        return c;
      })),
      html(`<p class="area-all-restaurants"><a href="/articles/${HUB}/">Every food deal in London, by day and by type<span aria-hidden="true"> &rarr;</span></a></p>`),
    );
  };
}

// BEST-OF GUIDES. A "More <topic> deals in London" table near the end of each "best X in London"
// guide: live deals on that food at restaurants the guide does not list (the ones it lists already
// carry a "Deal:" line from remark-venue-deals). Each guide's terms are in its data/topics/<topic>.json
// (or, for a guide with no topic config, data/food-deals/guide-deals.json, keyed by article slug):
//
//   dealLabel     the food, as it reads in "More <dealLabel> deals in London"
//   dealKeywords  words that make a deal this food when its name, offer or price says them
//   dealCuisines  the Restaurants v2 Cuisine, the deal's own style, or the chain's cuisine
//                 tag (data/food-deals/chains.json) that make a restaurant this food
//   dealStyles    words in the Restaurants v2 Style that do the same ("pizza" in "Neapolitan pizza")
//   dealMore      optional { url, label } for the closing link; the deals hub otherwise
//   dealDrinks    true where drinks deals belong (coffee, wine, beer, cocktail guides)
//   dealAreas     words in a deal's area or branches that put it in (a place guide: Chinatown)
//   dealChains    true to take any chain in data/food-deals/chains.json (the chains guide)
//   dealPlace     what the guide lists, singular ("bar"); "restaurant" otherwise
//
// A deal found through the restaurant alone (no keyword in the deal) must be a food deal: happy
// hours, bottomless drinks and BYO are left out. Membership deals (apps, birthdays, discount
// cards) count only when the offer itself names the food. One deal per restaurant, keyword
// matches first, at most TOPIC_MAX; under two, nothing prints. The section goes before the
// guide's practical section ("What to know", "Booking...") or else before "Continue planning".
const TOPICS = new URL("data/topics/", ROOT);
const GUIDE_DEALS = new URL("data/food-deals/guide-deals.json", ROOT);
const CHAINS = new URL("data/food-deals/chains.json", ROOT);
const TOPIC_MAX = 10;
const DRINK_TYPES = new Set(["happy-hour", "bottomless", "byo"]);
const DRINK = /\b(cocktails?|beers?|pints?|wines?|spritz(es)?|prosecco|lager|drinks|margaritas?|bubbles|mimosas?|martinis?|negronis?|sake|flights?)\b/i;
// "Multi-cuisine buffet (Chinese, Indian, Mexican...)" is not a deal on any one of them.
const MIXED = /multi-cuisine|world buffet|world grill/i;
// dealLoyalty (the coffee page): a coffee chain's own stamp card, app, cup or birthday reward counts,
// even when its offer says "drink" and gives no figure.
const LOYALTY = new Set(["app-reward", "loyalty", "byo", "birthday"]);
const TOPIC_HEAD = 45;
const VAGUE_BRANCH = /^(selected|select|participating|some|most|various|\d+ )/i;
const TOPIC_END = /^(what to know|booking|before you go|before you book|faq|frequently asked|tips for|eating this food well|how to use this|what to do with this|planning a)/i;
const TOPIC_TAIL = /^(continue planning|next$|plan the rest)/i;
let topicSpecs = null;
function topicIndex() {
  if (topicSpecs) return topicSpecs;
  const specs = new Map();
  try {
    for (const f of fs.readdirSync(TOPICS).filter((f) => f.endsWith(".json"))) {
      const t = JSON.parse(fs.readFileSync(new URL(f, TOPICS), "utf8"));
      if (t.article && t.dealLabel && t.dealTable !== false) specs.set(t.article.split("/").pop().replace(/\.md$/, ""), t);
    }
  } catch {}
  try { for (const [k, t] of Object.entries(JSON.parse(fs.readFileSync(GUIDE_DEALS, "utf8")))) if (!k.startsWith("_")) specs.set(k, t); } catch {}
  const snap = fs.existsSync(SNAPSHOT) ? JSON.parse(fs.readFileSync(SNAPSHOT, "utf8")) : [];
  const rows = new Map(snap.map((r) => [r.Slug, r]));
  let chainTags = new Map();
  let chainNames = new Set();
  try {
    const chains = JSON.parse(fs.readFileSync(CHAINS, "utf8")).chains;
    chainTags = new Map(chains.filter((c) => c.cuisine).map((c) => [venue(c.name), c.cuisine]));
    chainNames = new Set(chains.map((c) => venue(c.name)));
  } catch {}
  topicSpecs = { specs, rows, chainTags, chainNames };
  return topicSpecs;
}
const lc = (s) => (s ?? "").toLowerCase().replace(/-/g, " ").trim();
const wordRx = (words) => words?.length ? new RegExp(`\\b(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i") : null;

export function topicDeals(data, spec, onPage = { slugs: new Set(), names: new Set() }) {
  const { rows, chainTags, chainNames } = topicIndex();
  // dealAreas: a place guide (Chinatown) takes deals by where they are, not what they serve.
  const areas = wordRx(spec.dealAreas);
  const kw = wordRx(spec.dealKeywords);
  const not = wordRx(spec.dealExclude);
  const cuisines = new Set((spec.dealCuisines ?? []).map(lc));
  const styles = wordRx(spec.dealStyles);
  const listed = (d) => {
    const v = venue(d.name);
    return (d.slug && onPage.slugs.has(d.slug)) || [...onPage.names].some((n) => n === v || (n.length >= 8 && v.startsWith(n)));
  };
  // A coffee guide keeps its coffee deals first: a chain's half-price mains must not push them out.
  const dated = (r) => !spec.dealLoyalty && limited(r.d);
  const pick = new Map();
  for (const d of data.live) {
    const loyal = spec.dealLoyalty && LOYALTY.has(d.type) && /\bfree\b/i.test(d.offer);
    if (d.card || d.origin === "page" || !(loyal || /\d|half[- ]price/i.test(`${d.offer} ${d.price ?? ""}`)) || listed(d)) continue;
    const row = d.slug ? rows.get(d.slug) : null;
    if (row && row.Status !== "open") continue;
    // What the deal is about: the offer minus its asides, and only its opening words, so "salmon
    // tacos" deep in a sushi buffet's dish list does not make it a taco deal.
    const head = `${d.offer.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").slice(0, TOPIC_HEAD)} ${d.price && d.price.length <= 28 ? d.price : ""}`;
    if (MIXED.test(d.offer) || not?.test(`${d.name} ${head}`)) continue;
    // A bar offer that names the food after the drink ("sake flight or Japanese flight") is a
    // drinks deal; "oysters at £1 each, Southern snacks, cocktails" is a food one.
    const kwAt = kw ? head.search(kw) : -1;
    const drinkAt = head.search(DRINK);
    const inOffer = kwAt >= 0 && (spec.dealDrinks || drinkAt < 0 || kwAt < drinkAt);
    const tags = chainTags.get(venue(d.name)) ?? [];
    const byVenue = !!kw?.test(d.name) || cuisines.has(lc(d.style)) || (row && (cuisines.has(lc(row.Cuisine)) || !!styles?.test(row.Style ?? ""))) || tags.some((t) => cuisines.has(lc(t)))
      || (spec.dealChains && chainNames.has(venue(d.name)))
      || (!!areas && areas.test(`${d.area ?? ""} ${d.branches ?? ""} ${row?.Area ?? ""}`));
    if (!inOffer && !byVenue) continue;
    if (AREA_SKIP.has(d.type) && !inOffer && !(spec.dealLoyalty && byVenue)) continue;
    // Found through the restaurant alone, the deal has to be on its food, not its bar.
    if (!inOffer && !spec.dealDrinks && (DRINK_TYPES.has(d.type) || DRINK.test(head))) continue;
    const k = host(d.site) || venue(d.name);
    const cur = pick.get(k);
    if (!cur || (inOffer && !cur.inOffer) || (inOffer === cur.inOffer && areaOrder(d, cur.d) < 0)) pick.set(k, { d, inOffer });
  }
  return [...pick.values()].sort((a, b) => dated(b) - dated(a) || b.inOffer - a.inOffer || areaOrder(a.d, b.d)).slice(0, TOPIC_MAX).map((r) => r.d);
}

export function remarkTopicDeals() {
  return (tree, file) => {
    const path = String(file.history?.[0] ?? file.path ?? "").replace(/\\/g, "/");
    const slug = path.match(/\/articles\/([a-z0-9-]+)\.md$/)?.[1];
    const spec = slug && topicIndex().specs.get(slug);
    if (!spec) return;
    const data = load();
    if (!data) return;
    const deals = topicDeals(data, spec, pageVenues(tree));
    if (deals.length < 2) return;
    const kids = tree.children;
    // The table goes after the ranked sections, so only practical headings in the back
    // half of the page count: sushi opens with "Booking at a glance", which must not.
    const h2s = kids.map((n, i) => (n.type === "heading" && n.depth === 2 ? i : -1)).filter((i) => i >= 0);
    const backHalf = h2s.slice(Math.floor(h2s.length / 2));
    const tail = backHalf.find((i) => TOPIC_TAIL.test(textOf(kids[i]).trim())) ?? -1;
    let at = backHalf.find((i) => (tail === -1 || i < tail) && TOPIC_END.test(textOf(kids[i]).trim())) ?? -1;
    if (at === -1) at = tail;
    if (at === -1) at = kids.length;
    const place = spec.dealPlace ?? "restaurant";
    const header = [place[0].toUpperCase() + place.slice(1), "When", "Deal"];
    const more = spec.dealMore ?? { url: `/articles/${HUB}/`, label: "Every food deal in London, by day and by type" };
    kids.splice(at, 0,
      { type: "heading", depth: 2, children: [{ type: "text", value: `More ${spec.dealLabel} deals in London` }] },
      // Rob, 23 November 2026: say plainly that these are not part of the ranking.
      { type: "paragraph", children: [{ type: "text", value: `Some ${place}s above show their own deal under their entry. These places aren't in the ranking, but they have ${/^[aeiou]/i.test(spec.dealLabel) ? "an" : "a"} ${spec.dealLabel} deal on too.` }] },
      ...table(header, deals.map((d) => {
        const c = cellsFor(d, header);
        c[0] = nameCell(d); // the header is "Pub" or "Bar" on some guides, which cellsFor doesn't know
        c[1] = c[1].charAt(0).toUpperCase() + c[1].slice(1);
        // Where it runs, when that is one place: "Shiro, Broadgate Circle". "Selected branches"
        // and the like go after the offer; text that only says the branch is unknown goes.
        const b = branches(d.branches).replace(/\s*\([^)]*\)/g, "").replace(/\s*\(.*$/, "").trim();
        const first = (x) => norm(x.split(/\s+/)[0]);
        if (b && !/^All branches|not (named|stated|specified)/i.test(b) && norm(b) !== venue(d.name)) {
          if (/^not at /i.test(b)) c[2] += `, ${b.charAt(0).toLowerCase()}${b.slice(1)}`;
          else if (VAGUE_BRANCH.test(b)) c[2] += `, at ${b.charAt(0).toLowerCase()}${b.slice(1)}`;
          else if (b.length > 40) c[2] += `, at ${b}`;
          else if (!norm(d.name).includes(norm(b)) && first(b) !== first(d.name)) c[0] += `, ${b}`;
        }
        if (d.endDate) c[c.length - 1] += ` {until=${d.endDate}}`;
        return c;
      })),
      html(`<p class="area-all-restaurants"><a href="${escHtml(more.url)}">${escHtml(more.label)}<span aria-hidden="true"> &rarr;</span></a></p>`),
    );
  };
}

const MARKER = /^\{deals (list|more)=([^}\s]+)(?: heading=([^}]+))?\}$|^\{deals (today|best|ending|week|finder)\}$/;
const textOf = (node) => (node.value ?? "") + (node.children ?? []).map(textOf).join("");

export default function remarkDealTables() {
  return (tree) => {
    const kids = tree.children;
    for (let i = kids.length - 1; i >= 0; i--) {
      const p = kids[i];
      if (p.type !== "paragraph") continue;
      const m = textOf(p).trim().match(MARKER);
      if (!m) continue;
      const data = load();
      const nodes = !data ? [] : m[1] === "list" ? list(data, m[2]) : m[1] === "more" ? more(data, m[2], m[3]?.trim()) : m[4] === "best" ? best(data) : m[4] === "ending" ? ending(data) : m[4] === "week" ? [html(weekDealsHtml())] : m[4] === "finder" ? [html(finderHtml())] : today(data);
      kids.splice(i, 1, ...nodes);
    }
  };
}

// Non-food deals: gyms, spas, cinemas and activities. Each file in data/other-deals/ is an
// array of deals in the food shape plus "category"; data/other-deals/pages.json maps an
// article slug to { categories, heading, place, intro }. The table goes where the best-of
// table would, before the practical section in the back half of the page.
const OTHER = new URL("data/other-deals/", ROOT);
const OTHER_MAX = 24;
function otherData() {
  try {
    const pages = JSON.parse(fs.readFileSync(new URL("pages.json", OTHER), "utf8"));
    const today = new Date().toISOString().slice(0, 10);
    const deals = fs.readdirSync(OTHER).filter((f) => f.endsWith(".json") && f !== "pages.json")
      .flatMap((f) => JSON.parse(fs.readFileSync(new URL(f, OTHER), "utf8")))
      .filter((d) => d.offer && (d.sourceUrl || d.site) && (!d.endDate || d.endDate >= today) && !d.recheck);
    return { pages, deals };
  } catch { return null; }
}
export function remarkOtherDeals() {
  return (tree, file) => {
    const path = String(file.history?.[0] ?? file.path ?? "").replace(/\\/g, "/");
    const slug = path.match(/\/articles\/([a-z0-9-]+)\.md$/)?.[1];
    const data = slug && otherData();
    const spec = data?.pages[slug];
    if (!spec) return;
    const cats = new Set(spec.categories);
    const deals = data.deals.filter((d) => cats.has(d.category)).sort((a, b) => a.name.localeCompare(b.name) || (a.endDate ? 0 : 1) - (b.endDate ? 0 : 1)).slice(0, spec.max ?? OTHER_MAX);
    if (deals.length < 2) return;
    const kids = tree.children;
    const h2s = kids.map((n, i) => (n.type === "heading" && n.depth === 2 ? i : -1)).filter((i) => i >= 0);
    const backHalf = h2s.slice(Math.floor(h2s.length / 2));
    const tail = backHalf.find((i) => TOPIC_TAIL.test(textOf(kids[i]).trim())) ?? -1;
    let at = backHalf.find((i) => (tail === -1 || i < tail) && TOPIC_END.test(textOf(kids[i]).trim())) ?? -1;
    if (at === -1) at = tail;
    if (at === -1) at = kids.length;
    const header = [spec.place ?? "Where", "When", "Deal"];
    kids.splice(at, 0,
      { type: "heading", depth: 2, children: [{ type: "text", value: spec.heading }] },
      ...(spec.intro ? [{ type: "paragraph", children: [{ type: "text", value: spec.intro }] }] : []),
      ...table(header, deals.map((d) => {
        // "(£0)" after "Free trial" or "No joining fee" says nothing twice.
        const o = /^£0\b/.test(d.price ?? "") ? offer({ ...d, price: null }) : offer(d);
        const c = [nameCell(d), when(d) || "Ongoing", [o, where(d)].filter(Boolean).join(". ")];
        c[1] = c[1].charAt(0).toUpperCase() + c[1].slice(1);
        if (d.endDate) c[2] += ` {until=${d.endDate}}`;
        return c;
      })),
    );
  };
}

// DEALS THIS WEEK, for the London deals hub ({deals week}) and the home page strip. Dated
// offers that end in the next three weeks (food and non-food, soonest first, one per venue,
// only offers with a figure in them), topped up from best.json's any-day picks. Each item links
// to the page whose table carries the deal. The build date decides the list; remark-until
// hides an item in the reader's browser once its end date has passed.
const WEEK_DAYS = 21;
export function weekDeals(max = 6) {
  const data = load();
  const other = otherData();
  if (!data) return [];
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + WEEK_DAYS * 864e5).toISOString().slice(0, 10);
  const foodHref = (d) => {
    const key = Object.keys(d.show ?? {})[0] ?? (DEFAULT[d.type]?.(d)) ?? null;
    const page = key ? key.split("#")[0] : MORE_PAGE[d.type] ?? HUB;
    return `/articles/${page}/`;
  };
  const otherHref = (d) => {
    const slug = Object.entries(other?.pages ?? {}).find(([, s]) => s.categories.includes(d.category))?.[0];
    return slug ? `/articles/${slug}/` : "/articles/london-deals/";
  };
  // The link carries #deal=<venue>, which ArticleLayout turns into a jump to that venue's row.
  const item = (d, href, when) => {
    const name = d.name.replace(/\s*\(.*\)\s*$/, "");
    return { name, text: offer(d), when, href: `${href}#deal=${encodeURIComponent(name)}`, until: d.endDate ?? null };
  };
  const ends = (iso) => `Until ${new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }).replace(",", "")}`;
  const dated = [
    ...data.live.filter((d) => !d.card && d.origin !== "page").map((d) => [d, foodHref(d)]),
    ...(other?.deals ?? []).map((d) => [d, otherHref(d)]),
  ]
    .filter(([d]) => d.endDate && d.endDate >= from && d.endDate <= to && /\d/.test(`${d.offer} ${d.price ?? ""}`))
    .sort(([a], [b]) => a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name));
  const seen = new Set();
  // One per brand: "The Ivy Chelsea Garden" and "The Ivy Collection" are one chain here.
  const brand = (n) => n.toLowerCase().replace(/^the\s+/, "").split(/[\s'’]+/)[0];
  const out = [];
  for (const [d, href] of dated) {
    if (out.length >= Math.ceil(max * 2 / 3) || seen.has(brand(d.name))) continue;
    seen.add(brand(d.name)); out.push(item(d, href, ends(d.endDate)));
  }
  for (const p of data.best.anyDay ?? []) {
    if (out.length >= max) break;
    const d = findPick(data, p);
    if (!d || seen.has(brand(d.name))) continue;
    seen.add(brand(d.name));
    out.push({ ...item(d, foodHref(d), p.when), text: p.text });
  }
  return out;
}
export function weekDealsHtml(max = 6) {
  const items = weekDeals(max);
  if (!items.length) return "";
  const lis = items.map((x) => `<li class="week-deal"${x.until ? ` data-until="${x.until}"` : ""}><a href="${escHtml(x.href)}"><strong>${escHtml(x.name)}</strong><span class="deal-card__offer">${escHtml(x.text)}</span><span class="deal-card__when">${escHtml(x.when)}</span></a></li>`).join("");
  return `<ul class="week-deals">${lis}</ul>`;
}

// DEALS FINDER (/articles/london-deals-near-me/): every live food and non-food deal with the
// places it can be used, for the in-browser finder that sorts them by distance from a station or
// the reader's location. Locations come from data/deal-locations.json, which
// scripts/db/export-deal-locations.mjs (food, from the database) and scripts/locate-other-deals.mjs
// (cinemas, gyms, spas, activities) write.
const LOCATIONS = new URL("data/deal-locations.json", ROOT);
const DAY_RX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
// Days of the week a deal runs, as a 7-bit mask (bit 0 = Monday), or null when the text gives no
// weekday ("school holidays", "on your birthday"): the finder shows those on every day.
export function dayMask(text) {
  const s = (text ?? "").toLowerCase();
  if (!s.trim()) return null;
  // A day name, short or long: "Mon", "Tues", "Wednesday", "Saturdays".
  const D = String.raw`(mon|tue|wed|thu|fri|sat|sun)(?:day|days|s|nesday|nesdays|sday|sdays|rsday|rsdays|urday|urdays|r|rs|t)?`;
  if (/\b(daily|every ?day|nightly|all week|seven days|7 days)\b/.test(s) || new RegExp(String.raw`\bmon\w*\s*(?:–|-|to)\s*sun`).test(s)) return 127;
  let m = 0;
  const offRx = new RegExp(String.raw`(?:closed|except|not)\s+(?:on\s+)?${D}\b`, "g");
  const off = [...s.matchAll(offRx)].map((x) => DAY_RX[x[1]]);
  const body = s.replace(offRx, " ");
  if (/\bweekdays?\b/.test(body)) m |= 0b0011111;
  if (/\bweekends?\b/.test(body)) m |= 0b1100000;
  for (const x of body.matchAll(new RegExp(String.raw`\b${D}\s*(?:–|-|to)\s*${D}\b`, "g"))) {
    const [a, b] = [DAY_RX[x[1]], DAY_RX[x[2]]];
    for (let i = a; ; i = (i + 1) % 7) { m |= 1 << i; if (i === b) break; }
  }
  for (const x of body.matchAll(new RegExp(String.raw`\b${D}\b`, "g"))) m |= 1 << DAY_RX[x[1]];
  if (!m && off.length) m = 127; // "Evenings (closed Mondays)": every other day
  for (const i of off) m &= ~(1 << i);
  return m || null;
}
const FOOD_GROUP = { "happy-hour": "Happy hours", "set-menu": "Set menus and pre-theatre", "pre-theatre": "Set menus and pre-theatre",
  bottomless: "Bottomless brunch and all you can eat", "all-you-can-eat": "Bottomless brunch and all you can eat",
  "kids-eat-free": "Kids eat free", "two-for-one": "2-for-1 and money off", "percent-off": "2-for-1 and money off",
  "day-deal": "2-for-1 and money off", byo: "BYO", birthday: "Birthday freebies", student: "Student and NHS", "nhs-blue-light": "Student and NHS" };
const OTHER_GROUP = { cinema: "Cinemas", gym: "Gyms and fitness", spa: "Spas", karaoke: "Games and activities", bowling: "Games and activities",
  "escape-room": "Games and activities", climbing: "Games and activities", "mini-golf": "Games and activities", activity: "Games and activities" };
export function finderData() {
  const data = load();
  const other = otherData();
  if (!data) return { deals: [], stations: [] };
  const loc = fs.existsSync(LOCATIONS) ? JSON.parse(fs.readFileSync(LOCATIONS, "utf8")) : {};
  const foodHref = (d) => {
    const key = Object.keys(d.show ?? {})[0] ?? (DEFAULT[d.type]?.(d)) ?? null;
    return `/articles/${key ? key.replace("#", "/#") : `${MORE_PAGE[d.type] ?? HUB}/`}`.replace(/\/\/#/, "/#").replace(/([^/])$/, "$1");
  };
  const otherHref = (d) => {
    const slug = Object.entries(other?.pages ?? {}).find(([, s]) => s.categories.includes(d.category))?.[0];
    return `/articles/${slug ?? "london-deals"}/`;
  };
  const row = (d, group, href, places) => ({
    n: d.name.replace(/\s*\(.*\)\s*$/, ""), o: offer(d), w: [d.days, d.times].filter(Boolean).join(", "),
    c: [d.conditions, branches(d.branches)].filter(Boolean).map((x) => x.replace(/\.$/, "")).join(". "),
    g: group, h: href, s: d.sourceUrl ?? d.site ?? null, e: d.endDate ?? null, m: dayMask(d.days), p: places,
  });
  const deals = [];
  for (const d of data.live) {
    if (d.card || d.origin === "page" || !/\d|free/i.test(`${d.offer} ${d.price ?? ""}`)) continue;
    const places = loc.food?.[d.name];
    if (places?.length) deals.push(row(d, FOOD_GROUP[d.type] ?? "Other food and drink", foodHref(d), places));
  }
  for (const d of other?.deals ?? []) {
    const places = loc.other?.[d.name];
    if (places?.length) deals.push(row(d, OTHER_GROUP[d.category] ?? "Games and activities", otherHref(d), places));
  }
  return { deals, stations: loc.stations ?? [] };
}
// The finder's form ({deals finder}). public/deals-finder.js fills it from /deals-finder.json;
// ?v= changes with every build so the browser never keeps an old deals list.
export function finderHtml() {
  const v = Date.now().toString(36);
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return `<div class="deals-finder" data-deals-finder data-src="/deals-finder.json?v=${v}">
<form class="deals-finder__form" autocomplete="off">
<label class="deals-finder__near">Near <input name="near" list="df-stations" placeholder="A station, such as Covent Garden" /></label>
<datalist id="df-stations"></datalist>
<button type="button" class="deals-finder__locate" data-df-locate>Use my location</button>
<label>Day <select name="day">${days.map((d) => `<option value="${d.slice(0, 3).toLowerCase()}">${d}</option>`).join("")}<option value="any">Any day</option></select></label>
<label>Within <select name="within"><option value="500">500 m</option><option value="1000" selected>1 km</option><option value="2000">2 km</option><option value="5000">5 km</option></select></label>
</form>
<div class="deals-finder__types" role="group" aria-label="Deal types" data-df-types><button type="button" class="deals-finder__type" data-df-all aria-pressed="true">All deals</button></div>
<p class="deals-finder__status" data-df-status aria-live="polite">Loading <span data-df-count>the deals</span>…</p>
<ol class="deals-finder__results" data-df-results></ol>
<noscript><p>The finder needs JavaScript. Every deal is also listed on the <a href="/articles/food-deals-london/">food deals</a> and <a href="/articles/london-deals/">London deals</a> pages.</p></noscript>
</div>
<script src="/deals-finder.js?v=${v}" defer></script>`;
}
