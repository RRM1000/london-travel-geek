// Turns two fenced blocks into the cards readers act on, at build time.
//
//   ```venue-card
//   Price: £33 rib of beef
//   Booking: hard | Tables released Thursdays, 10.30am
//   Sunday hours: 12pm to 4pm
//   Button: Book a table | https://...
//   ```
// Goes under a venue's facts strip. Any "Label: value" line becomes a cell, so each kind of list
// can carry its own (Kitchen closes, Step-free, Entry, Walk-ins). Two labels are special:
//   Booking  "<level> | <note>", level one of: walk-in, easy, ahead, hard, none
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
// The italic facts strip above a venue card ("££ · station · Cited by N sources · awards", written by
// scripts/sync-article-facts.mjs) stays in the markdown and is printed inside the card instead: the
// station as a cell, the awards and the source count along the top.
//
// A misspelt level or a line without its parts stops the build rather than printing half a card.
import path from "node:path";
import { visit } from "unist-util-visit";

const PARTNER = "WWP7I0R";
const LEVELS = {
  "walk-in": "Walk-ins welcome",
  easy: "Easy to book",
  ahead: "Book ahead",
  hard: "Hard to book",
  none: "No booking needed",
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (value) =>
  value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    if (i < 1) throw new Error(`venue card: no label in "${l}"`);
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  });
const parts = (v, n, what) => {
  const p = v.split("|").map((x) => x.trim());
  if (p.length !== n || p.some((x) => !x)) throw new Error(`${what} needs ${n} parts split by "|": "${v}"`);
  return p;
};

const text = (n) => n.value ?? (n.children ?? []).map(text).join("");

/** { station, cited, awards } from the facts strip, or null when the paragraph is not one. */
function readStrip(node) {
  if (node?.type !== "paragraph" || node.children.length !== 1 || node.children[0].type !== "emphasis") return null;
  const [band, station, ...rest] = text(node).split(" · ").map((x) => x.trim());
  if (!/^£+$/.test(band) || !station) return null;
  return { station, cited: rest.find((x) => /^Cited by/.test(x)), awards: rest.filter((x) => !/^Cited by/.test(x)) };
}

/** The strip above the card at `index`, looking back past a printed deal but not past a heading. */
function findStrip(siblings, index) {
  for (let at = index - 1; at >= 0 && siblings[at].type !== "heading"; at--) {
    const facts = readStrip(siblings[at]);
    if (facts) return { at, facts };
  }
  return null;
}

function venueCard(value, strip) {
  const cells = [];
  const cell = (label, v) => cells.push(`<div class="venue-card__cell"><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`);
  let button = "";
  let booking = "";
  for (const [label, v] of lines(value)) {
    if (label === "Button") {
      const [words, url] = parts(v, 2, "Button");
      if (!/^https?:\/\//.test(url)) throw new Error(`venue card: button is not a URL: ${url}`);
      button = `<a class="venue-card__button" href="${esc(url)}" target="_blank" rel="noopener">${esc(words)}</a>`;
    } else if (label === "Booking") {
      const [level, note] = parts(v, 2, "Booking");
      if (!LEVELS[level]) throw new Error(`venue card: unknown booking level "${level}"`);
      booking =
        `<div class="venue-card__booking"><strong class="venue-card__level venue-card__level--${level}">${LEVELS[level]}</strong>` +
        `<span class="venue-card__note">${esc(note)}</span></div>`;
    } else cell(label, v);
  }
  if (strip) cell("Nearest station", strip.station);
  // Two or four cells sit in pairs; anything else runs three to a row.
  const pairs = cells.length === 2 || cells.length === 4 ? " venue-card__facts--pairs" : "";
  const award = (a) => `<li>${esc(a).replace(/^(#\d+),/, "<strong>$1</strong>")}</li>`;
  const top = strip && (strip.awards.length || strip.cited)
    ? `<ul class="venue-card__awards">${strip.awards.map(award).join("")}${strip.cited ? `<li class="venue-card__cited">${esc(strip.cited)}</li>` : ""}</ul>`
    : "";
  const foot = booking || button ? `<div class="venue-card__foot">${booking}${button}</div>` : "";
  return `<div class="venue-card">${top}<dl class="venue-card__facts${pairs}">${cells.join("")}</dl>${foot}</div>`;
}

function bookBox(value, slug) {
  let title = "Ways to book";
  let note = "";
  const options = [];
  for (const [label, v] of lines(value)) {
    if (label === "Title") title = v;
    else if (label === "Note") note = v;
    else if (label === "Option") {
      const [badge, name, price, text, cta, target] = parts(v, 6, "Option");
      const gyg = /^\d+$/.test(target);
      if (!gyg && !/^(https:\/\/|\/|#)/.test(target)) throw new Error(`book box: bad link "${target}"`);
      const href = gyg ? `https://www.getyourguide.com/activity/-t${target}?partner_id=${PARTNER}&cmp=${slug}-book-box` : target;
      const attrs = gyg
        ? ` target="_blank" rel="sponsored nofollow noopener" data-affiliate="gyg" data-venue="${target}"`
        : /^https:/.test(target) ? ` target="_blank" rel="noopener"` : "";
      options.push(
        `<li class="book-box__option"><span class="book-box__badge">${esc(badge)}</span><strong class="book-box__name">${esc(name)}</strong>` +
        `<span class="book-box__text">${esc(text)}</span><span class="book-box__price">${esc(price)}</span>` +
        `<a class="book-box__button${gyg ? "" : " book-box__button--plain"}" href="${esc(href)}"${attrs}>${esc(cta)}${gyg ? '<span class="book-box__ad">ad</span>' : ""}</a></li>`,
      );
    } else throw new Error(`book box: unknown line "${label}"`);
  }
  return (
    `<aside class="book-box" aria-label="${esc(title)}"><p class="book-box__title">${esc(title)}</p>` +
    `<ul class="book-box__options">${options.join("")}</ul>${note ? `<p class="book-box__note">${esc(note)}</p>` : ""}</aside>`
  );
}

export default function remarkVenueCards() {
  return (tree, file) => {
    const source = file?.path ?? file?.history?.[0] ?? "";
    const slug = path.basename(String(source), path.extname(String(source)));
    visit(tree, "code", (node, index, parent) => {
      if (node.lang !== "venue-card" && node.lang !== "book-box") return;
      const strip = node.lang === "venue-card" ? findStrip(parent.children, index) : null;
      try {
        node.value = node.lang === "venue-card" ? venueCard(node.value, strip?.facts) : bookBox(node.value, slug);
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
  };
}
