// Expands the `<div data-stay-strip></div>` markers that balance-gyg-widgets.mjs
// places into the stay strip, at build time: one pair of dates, then
// Hotels.com or Booking.com (Rob, 25 December 2026), with any hotel sale CJ
// lists for us underneath.
//
// The marker holds nothing but its position on the page. The link is built
// here from scripts/lib/affiliate.mjs, so the CJ id lives in one place rather
// than in every article the balancer touches. The script in ArticleLayout adds
// the reader's dates to the link; without it, each button still opens
// that site's London search.
//
// `<div data-stay-strip="free-cancellation"></div>` is the where-to-stay variant
// (placed by hand, 30 Nov 2026): the same search with the free-cancellation
// filter on, tagged with the page's slug as CJ's sid.
import fs from "node:fs";
import path from "node:path";
import { visit } from "unist-util-visit";
import { bookingSearchLink, hotelOfferLink, staySearchLink, stayFreeCancelLink, withCjSid } from "../../scripts/lib/affiliate.mjs";

const MARKER = /^<div data-stay-strip><\/div>$/;
const FREE_CANCEL_MARKER = /^<div data-stay-strip="free-cancellation"><\/div>$/;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Sales from data/hotel-offers.json that are still running on the build date.
// Bundled into the article page, this file sits in dist/, where ../../data is not the data folder: use the working directory then.
const HERE = new URL("../../data/hotel-offers.json", import.meta.url);
const OFFERS = JSON.parse(fs.readFileSync(fs.existsSync(HERE) ? HERE : path.join(process.cwd(), "data", "hotel-offers.json"), "utf8")).offers;
const today = () => new Date().toISOString().slice(0, 10);

function offersHtml(slug) {
  return OFFERS.filter((o) => o.ends >= today())
    .map((o) => {
      const until = new Date(`${o.ends}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
      return (
        `<p class="stay-strip__offer" data-offer-ends="${o.ends}">` +
        `<a href="${esc(hotelOfferLink(o.destination, slug))}" target="_blank" rel="sponsored nofollow noopener" data-affiliate="cj" data-placement="stay-offer" data-venue="${esc(`${o.merchant} sale`)}">${esc(`${o.merchant}: ${o.text}`)}</a>, until ${until}</p>`
      );
    })
    .join("");
}

// Neither site is always first, or the first button would win whoever it was:
// half the pages, fixed by their slug, put Booking.com first.
const bookingFirst = (slug) => [...slug].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 2 === 0;

function button({ href, name, venue, params }) {
  return `<a class="stay-strip__go" href="${esc(href)}" target="_blank" rel="sponsored nofollow noopener" data-affiliate="cj" data-placement="stay-strip" data-venue="${esc(venue)}" data-date-params="${params}">${name}</a>`;
}

function stripHtml({ slug, lead, sub, hotels, booking }) {
  if (!hotels.href || !booking.href) return "";
  const buttons = [
    button({ ...hotels, name: "Hotels.com", params: "startDate,endDate" }),
    button({ ...booking, name: "Booking.com", params: "checkin,checkout" }),
  ];
  if (bookingFirst(slug)) buttons.reverse();
  return (
    `<aside class="stay-strip" aria-label="${lead}">` +
    `<form class="stay-strip__form" data-stay-strip-form>` +
    `<p class="stay-strip__lead"><strong>${lead}</strong><span class="stay-strip__ad">ad</span><span class="stay-strip__sub">${sub}</span></p>` +
    `<label class="stay-strip__date"><span aria-hidden="true">In</span><input type="date" name="startDate" aria-label="Check-in date"></label>` +
    `<label class="stay-strip__date"><span aria-hidden="true">Out</span><input type="date" name="endDate" aria-label="Check-out date"></label>` +
    buttons.join("") +
    `</form>${offersHtml(slug)}</aside>`
  );
}

export default function remarkStayStrips() {
  return (tree, file) => {
    const source = file?.path ?? file?.history?.[0] ?? "";
    const slug = path.basename(String(source), path.extname(String(source)));
    visit(tree, "html", (node) => {
      const v = (node.value ?? "").trim();
      if (MARKER.test(v)) {
        node.value = stripHtml({
          slug,
          lead: "Hotels in London",
          sub: "Pick your dates, then compare prices on either site",
          hotels: { href: withCjSid(staySearchLink(), slug), venue: "Hotels.com London search" },
          booking: { href: bookingSearchLink(slug), venue: "Booking.com London search" },
        });
      } else if (FREE_CANCEL_MARKER.test(v)) {
        node.value = stripHtml({
          slug,
          lead: "London hotels with free cancellation",
          sub: "Pick your dates, then compare prices on either site",
          hotels: { href: stayFreeCancelLink(slug), venue: "Hotels.com free-cancellation search" },
          booking: { href: bookingSearchLink(slug, { freeCancel: true }), venue: "Booking.com free-cancellation search" },
        });
      }
    });
  };
}
