// Turns two fenced blocks, and the facts line above a GetYourGuide tour, into the cards readers act
// on, at build time. The writing rules are in docs/VENUE-CARDS.md; `node scripts/check-cards.mjs`
// tests a page.
//
//   ```venue-card
//   What to order: Rib of beef
//   Price: £33
//   Where: Denman Street, W1 · 2 min from Piccadilly Circus
//   Booking: hard | Tables released Thursdays, 10.30am
//   Button: Book a table | https://...
//   ```
// Goes directly under a venue's heading and its italic facts strip. Any "Label: value" line is a
// cell. Two labels are special:
//   Booking  "<level> | <note>", level one of LEVELS below
//   Button   "<text> | <url>". The text says where it lands: "Book a table" only for a booking page.
//
//   ```book-box
//   Title: Ways to book
//   Option: Badge | Name | Price | One line of what you get | Button text | GetYourGuide id or URL
//   Note: one closing line
//   ```
// Goes near the top of a tour, ticket or day trip guide. A bare number is a GetYourGuide product:
// the partner id, cmp and rel are added here, so no article types them.
//
// The italic facts strip ("££ · station · Cited by N sources · awards", written by
// scripts/sync-article-facts.mjs) stays in the markdown and is printed inside the card instead: its
// awards and source count along the top, and whatever else it holds as a "Where" cell unless the
// card gives its own. A strip that ends in a GetYourGuide link becomes a card with no block at all.
//
// Every card carries a Save button for the place its heading names (src/scripts/saved.ts), unless a card
// above it under the same heading already has it.
//
// A misspelt level or a line without its parts stops the build rather than printing half a card.
import path from "node:path";
import { visit } from "unist-util-visit";
import { awinUrl, cjAdvertiserUrl, skiddleUrl } from "../../scripts/lib/affiliate.mjs";
import { ticketmasterLink } from "./ticketmaster.mjs";

const PARTNER = "WWP7I0R";
const LEVELS = {
  "walk-in": "Walk-ins welcome",
  easy: "Easy to book",
  ahead: "Book ahead",
  hard: "Hard to book",
  none: "No booking needed",
  nobookings: "No bookings taken",
  ticket: "Ticket needed",
  free: "Free entry",
};
const GREEN = new Set(["walk-in", "easy", "none", "free"]);
const PLACE = ["Where", "Nearest station", "Address"];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (value) =>
  value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    if (i < 1) throw new Error(`card: no label in "${l}"`);
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  });
const parts = (v, n, what) => {
  const p = v.split("|").map((x) => x.trim());
  if (p.length !== n || p.some((x) => !x)) throw new Error(`${what} needs ${n} parts split by "|": "${v}"`);
  return p;
};

// A link inside a strip is marked, so its part can be told from plain text.
const LINK = "\u0001";
const text = (n) =>
  n.type === "html" ? (/^<a /.test(n.value) ? LINK : "")
  : n.type === "link" ? LINK + n.children.map(text).join("")
  : n.value ?? (n.children ?? []).map(text).join("");

const AWARD = /#\s?\d|\bNo\.\s?\d|\bwinner|\bwon\b|michelin|\bbib\b|award|champion|shortlist|finalist|world's|good food guide|pub of the year|London Icon/i;
const BOOKING = /^(no bookings?|no reservations?|walk[- ]ins?|bookable|book|books|booking|reserve|pre-paid|queue)\b/i;

/** The parts of a facts strip, or null when the paragraph is not one. */
function readStrip(node) {
  if (node?.type !== "paragraph" || node.children.length !== 1 || node.children[0].type !== "emphasis") return null;
  const all = text(node).split(" · ").map((x) => x.trim()).filter(Boolean);
  if (all.length < 2 && !/^(£|Cited by)/.test(all[0] ?? "")) return null;
  if (/^(photo|image)\b/i.test(all[0])) return null;
  const strip = { price: "", cited: "", awards: [], links: 0, rest: [] };
  for (const p of all) {
    if (p.includes(LINK)) strip.links++;
    else if (!strip.price && /^£/.test(p)) strip.price = p;
    else if (/^Cited by/.test(p)) strip.cited = p;
    else if (AWARD.test(p)) strip.awards.push(p);
    else if (!BOOKING.test(p)) strip.rest.push(p);
  }
  return strip;
}

/** The strip above the card at `index`, looking back past a printed deal but not past a heading. */
function findStrip(siblings, index) {
  for (let at = index - 1; at >= 0 && siblings[at].type !== "heading"; at--) {
    const facts = readStrip(siblings[at]);
    if (facts) return { at, facts };
  }
  return null;
}

/** The Save button for the card at `index`, named by the heading above it: "Oma, Borough Market — ..." is
 *  saved as "Oma, Borough Market". */
function saveButton(siblings, index, used) {
  let at = index;
  while (at >= 0 && siblings[at].type !== "heading") at--;
  const heading = siblings[at];
  if (!heading || used.has(heading)) return "";
  const name = text(heading).replaceAll(LINK, "").replace(/^\d+\.\s+/, "").split(" — ")[0].trim();
  if (!name) return "";
  used.add(heading);
  return `<button type="button" class="save-btn" data-save="${esc(name)}">Save</button>`;
}
const actions = (save, button) => (save || button ? `<div class="venue-card__actions">${save}${button}</div>` : "");

const cellHtml = ([label, v]) => `<div class="venue-card__cell"><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`;

/** Rows of three, or pairs when that leaves no row with a single cell in it. */
function panel({ awards = [], cited = "", cells, foot = "" }) {
  const pairs = cells.length === 2 || cells.length === 4 ? " venue-card__facts--pairs" : "";
  const award = (a) => `<li>${esc(a).replace(/^(#\s?\d+|No\.\s?\d+)( of \d+)?,?/, "<strong>$1</strong>$2")}</li>`;
  const top = awards.length || cited
    ? `<ul class="venue-card__awards">${awards.map(award).join("")}${cited ? `<li class="venue-card__cited">${esc(cited)}</li>` : ""}</ul>`
    : "";
  return (
    `<div class="venue-card">${top}<dl class="venue-card__facts${pairs}">${cells.map(cellHtml).join("")}</dl>` +
    `${foot ? `<div class="venue-card__foot">${foot}</div>` : ""}</div>`
  );
}

const status = (cls, title, note) =>
  `<div class="venue-card__booking"><strong class="venue-card__level${cls}">${esc(title)}</strong>` +
  `${note ? `<span class="venue-card__note">${esc(note)}</span>` : ""}</div>`;

// A button to a partner's site goes out through its tracking link, as a link in prose does (remark-partner-links.mjs).
function partnerButton(url, slug) {
  const wrapped = awinUrl(url, slug) ?? cjAdvertiserUrl(url, slug);
  if (wrapped) return { url: wrapped.url, network: wrapped.url.includes("awin1.com") ? "awin" : "cj" };
  const tm = ticketmasterLink(url, slug);
  if (tm) return { url: tm.url, network: "ticketmaster", page: tm.page };
  const tagged = skiddleUrl(url, slug);
  return tagged ? { url: tagged, network: "skiddle" } : undefined;
}

function venueCard(value, strip, save, slug) {
  const cells = [];
  let button = "";
  let booking = "";
  for (const [label, v] of lines(value)) {
    if (!v) throw new Error(`venue card: "${label}" is empty`);
    if (label === "Button") {
      const [words, url] = parts(v, 2, "Button");
      if (!/^(https?:\/\/|\/)/.test(url)) throw new Error(`venue card: button is not a URL: ${url}`);
      const partner = url.startsWith("/") ? undefined : /^https:\/\/www\.getyourguide\.com\/.*partner_id=/.test(url) ? { url, network: "gyg" } : partnerButton(url, slug);
      const attrs = partner
        ? ` target="_blank" rel="sponsored nofollow noopener" data-affiliate="${partner.network}"${partner.page ? ` data-page="${esc(partner.page)}"` : ""}`
        : url.startsWith("/") ? "" : ' target="_blank" rel="noopener"';
      button = `<a class="venue-card__button" href="${esc(partner?.url ?? url)}"${attrs}>${esc(words)}${partner ? '<span class="book-box__ad">ad</span>' : ""}</a>`;
    } else if (label === "Booking") {
      const [level, note] = v.includes("|") ? parts(v, 2, "Booking") : [v, ""];
      if (!LEVELS[level]) throw new Error(`venue card: unknown booking level "${level}"`);
      booking = status(` venue-card__level--${GREEN.has(level) ? "open" : level === "hard" ? "hard" : "ahead"}`, LEVELS[level], note);
    } else cells.push([label, v]);
  }
  const has = (l) => cells.some(([label]) => label === l);
  if (strip?.price && !has("Price")) cells.unshift(["Price", strip.price]);
  if (strip?.rest.length && !PLACE.some(has)) cells.push(["Where", strip.rest.join(" · ")]);
  if (strip?.links && !button) throw new Error("venue card: the facts line above has a link, so the card needs a Button");
  return panel({ awards: strip?.awards, cited: strip?.cited, cells, foot: booking + actions(save, button) });
}

/** A tour's facts line, "£47 · 5 hours · 4.8 from 896 reviews · <a …>Book on GetYourGuide</a>". */
function tourCard(node, save) {
  if (node.children.length !== 1 || node.children[0].type !== "emphasis") return null;
  const kids = node.children[0].children;
  const open = kids.filter((k) => k.type === "html" && /^<a [^>]*data-affiliate="gyg"/.test(k.value));
  if (open.length !== 1) return null;
  const all = kids.map((k) => (k.type === "html" ? (k.value === "</a>" ? "" : LINK) : text(k))).join("").split(" · ").map((x) => x.trim());
  if (!/^(from )?£/i.test(all[0] ?? "")) return null;
  const cells = [["Price", all[0]]];
  let rating = "";
  const more = [];
  for (const p of all.slice(1)) {
    if (p.includes(LINK)) continue;
    if (/^\d(\.\d)? from [\d,]+ reviews?$/.test(p)) rating = p;
    else if (/^(about |around |up to )?[\d½¼¾–.-]+[\d½¼¾–. -]*(hours?|minutes?|days?)\b/i.test(p)) cells.push(["Takes", p]);
    else if (/^starts? (at|from|in|near|outside) /i.test(p)) cells.push(["Starts", p.replace(/^starts? (at |from |in )?/i, "").replace(/^./, (c) => c.toUpperCase())]);
    else if (/^groups? of /i.test(p)) cells.push(["Group size", p.replace(/^groups? of /i, "").replace(/^./, (c) => c.toUpperCase())]);
    else more.push(p);
  }
  if (more.length) cells.push(["Good to know", more.join(" · ").replace(/^./, (c) => c.toUpperCase())]);
  const [stars, reviews] = rating.split(" from ");
  const foot = (rating ? `<div class="venue-card__booking"><strong class="venue-card__rating">${stars} out of 5</strong><span class="venue-card__note">From ${reviews} on GetYourGuide</span></div>` : "<span></span>") +
    actions(save(), `${open[0].value.replace("<a ", '<a class="venue-card__button" ')}Check dates<span class="book-box__ad">ad</span></a>`);
  return panel({ cells, foot });
}

function bookBox(value, slug) {
  let title = "Ways to book";
  let note = "";
  const options = [];
  for (const [label, v] of lines(value)) {
    if (label === "Title") title = v;
    else if (label === "Note") note = v;
    else if (label === "Option") {
      const [badge, name, price, words, cta, target] = parts(v, 6, "Option");
      const gyg = /^\d+$/.test(target);
      if (!gyg && !/^(https:\/\/|\/|#)/.test(target)) throw new Error(`book box: bad link "${target}"`);
      if (/getyourguide\.com/.test(target)) throw new Error(`book box: give the GetYourGuide number, not its URL: "${target}"`);
      const href = gyg ? `https://www.getyourguide.com/activity/-t${target}?partner_id=${PARTNER}&cmp=${slug}-book-box` : target;
      const attrs = gyg
        ? ` target="_blank" rel="sponsored nofollow noopener" data-affiliate="gyg" data-venue="${target}"`
        : /^https:/.test(target) ? ` target="_blank" rel="noopener"` : "";
      options.push(
        `<li class="book-box__option"><span class="book-box__badge">${esc(badge)}</span><strong class="book-box__name">${esc(name)}</strong>` +
        `<span class="book-box__text">${esc(words)}</span><span class="book-box__price">${esc(price)}</span>` +
        `<a class="book-box__button${gyg ? "" : " book-box__button--plain"}" href="${esc(href)}"${attrs}>${esc(cta)}${gyg ? '<span class="book-box__ad">ad</span>' : ""}</a></li>`,
      );
    } else throw new Error(`book box: unknown line "${label}"`);
  }
  if (options.length < 2 || options.length > 4) throw new Error(`book box: ${options.length} options; it takes two to four`);
  return (
    `<aside class="book-box" aria-label="${esc(title)}"><p class="book-box__title">${esc(title)}</p>` +
    `<ul class="book-box__options">${options.join("")}</ul>${note ? `<p class="book-box__note">${esc(note)}</p>` : ""}</aside>`
  );
}

export default function remarkVenueCards() {
  return (tree, file) => {
    const source = file?.path ?? file?.history?.[0] ?? "";
    const slug = path.basename(String(source), path.extname(String(source)));
    const used = new Set();
    visit(tree, "code", (node, index, parent) => {
      if (node.lang !== "venue-card" && node.lang !== "book-box") return;
      const strip = node.lang === "venue-card" ? findStrip(parent.children, index) : null;
      try {
        node.value = node.lang === "venue-card" ? venueCard(node.value, strip?.facts, saveButton(parent.children, index, used), slug) : bookBox(node.value, slug);
      } catch (e) {
        throw new Error(`${slug}: ${e.message}`);
      }
      node.type = "html";
      delete node.lang;
      delete node.meta;
      if (strip) {
        // A deal printed between the strip and the card moves below the card.
        const between = parent.children.slice(strip.at + 1, index);
        parent.children.splice(strip.at, index - strip.at + 1, node, ...between);
        return strip.at + 1;
      }
    });
    visit(tree, "paragraph", (node, index, parent) => {
      const html = tourCard(node, () => saveButton(parent.children, index, used));
      if (!html) return;
      node.type = "html";
      node.value = html;
      delete node.children;
    });
  };
}
