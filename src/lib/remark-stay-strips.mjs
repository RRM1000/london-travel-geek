// Expands the `<div data-stay-strip></div>` markers that balance-gyg-widgets.mjs
// places into the Hotels.com stay strip, at build time.
//
// The marker holds nothing but its position on the page. The link is built
// here from scripts/lib/affiliate.mjs, so the CJ id lives in one place rather
// than in every article the balancer touches. The script in ArticleLayout adds
// the reader's dates to the link; without it, the button still opens
// Hotels.com's London search.
//
// `<div data-stay-strip="free-cancellation"></div>` is the where-to-stay variant
// (placed by hand, 30 Nov 2026): the same search with the free-cancellation
// filter on, tagged with the page's slug as CJ's sid.
import path from "node:path";
import { visit } from "unist-util-visit";
import { staySearchLink, stayFreeCancelLink, withCjSid } from "../../scripts/lib/affiliate.mjs";

const MARKER = /^<div data-stay-strip><\/div>$/;
const FREE_CANCEL_MARKER = /^<div data-stay-strip="free-cancellation"><\/div>$/;

function stripHtml({ href, lead, sub, venue }) {
  if (!href) return "";
  const h = href.replace(/&/g, "&amp;");
  return (
    `<aside class="stay-strip" aria-label="${lead} on Hotels.com">` +
    `<form class="stay-strip__form" data-stay-strip-form>` +
    `<p class="stay-strip__lead"><strong>${lead}</strong><span class="stay-strip__ad">ad</span><span class="stay-strip__sub">${sub}</span></p>` +
    `<label class="stay-strip__date"><span aria-hidden="true">In</span><input type="date" name="startDate" aria-label="Check-in date"></label>` +
    `<label class="stay-strip__date"><span aria-hidden="true">Out</span><input type="date" name="endDate" aria-label="Check-out date"></label>` +
    `<a class="stay-strip__go" href="${h}" target="_blank" rel="sponsored nofollow noopener" data-affiliate="cj" data-venue="${venue}">Search</a>` +
    `</form></aside>`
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
          href: withCjSid(staySearchLink(), slug),
          lead: "Hotels in London",
          sub: "Prices for your dates on Hotels.com",
          venue: "Hotels.com London search",
        });
      } else if (FREE_CANCEL_MARKER.test(v)) {
        node.value = stripHtml({
          href: stayFreeCancelLink(slug),
          lead: "London hotels with free cancellation",
          sub: "Fully refundable rooms for your dates on Hotels.com",
          venue: "Hotels.com free-cancellation search",
        });
      }
    });
  };
}
