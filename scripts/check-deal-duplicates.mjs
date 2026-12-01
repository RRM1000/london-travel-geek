// Finds entries where the build's "Deal" box (remark-venue-deals) repeats a deal the article's own
// prose already gives: the same price, percentage or "10th drink" figure in both. The box is the
// copy to keep (it drops off when the deal ends), so the prose is what to cut.
//
//   node scripts/check-deal-duplicates.mjs            # every article
//   node scripts/check-deal-duplicates.mjs <slug>     # one
import fs from "node:fs";
import path from "node:path";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import remarkVenueDeals from "../src/lib/remark-venue-deals.mjs";

const DIR = "src/content/articles";
const only = process.argv[2];
const text = (n) => (n.value ?? "") + (n.children ?? []).map(text).join(" ");
const isBox = (n) => n.type === "paragraph" && n.children?.some((c) => c.data?.hProperties?.className?.includes?.("venue-deal__tag"));
const tokens = (s) => new Set((s.match(/£\d+(?:\.\d{2})?|\d+(?:\.\d+)?%|\b\d+(?:st|nd|rd|th)\b|\b2[- ]for[- ]1\b|\bhalf[- ]price\b|\b\d+ (?:stamps?|beans?|stars?|points?)\b/gi) ?? []).map((t) => t.toLowerCase()));

// Entries where the prose and the box share a figure by coincidence, not the same deal.
const ALLOW = new Set([
  "best-fusion-restaurants-london | Ayllu, Paddington — Nikkei for £29 at lunch", // weekday lunch £29 vs Twixmas menu £29
  "best-sunday-roast-london | Hawksmoor, Spitalfields", // £35 sirloin roast vs £35 set menu
]);

let found = 0;
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".md")).sort()) {
  const slug = f.replace(/\.md$/, "");
  if (only && slug !== only) continue;
  const md = fs.readFileSync(path.join(DIR, f), "utf8").replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n/, "");
  const tree = fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  remarkVenueDeals()(tree, { path: path.resolve(DIR, f) });
  const kids = tree.children;
  for (let i = 0; i < kids.length; i++) {
    if (!isBox(kids[i])) continue;
    let h = i - 1;
    while (h >= 0 && kids[h].type !== "heading") h--;
    let e = i + 1;
    while (e < kids.length && kids[e].type !== "heading") e++;
    const head = h >= 0 ? text(kids[h]).trim() : "?";
    if (ALLOW.has(`${slug} | ${head}`)) continue;
    // facts lines (a paragraph that opens in italics) are written by the Sheet sync, not prose
    const prose = kids.slice(h + 1, e).filter((n) => !isBox(n) && !(n.type === "paragraph" && n.children?.[0]?.type === "emphasis")).map(text).join(" ");
    const box = tokens(text(kids[i]));
    const same = [...tokens(prose)].filter((t) => box.has(t));
    // A "The deal:" paragraph under a box is a repeat even with no price in it (Black Sheep's app points).
    if (/\bThe deal:/.test(prose)) same.push('"The deal:" paragraph');
    if (same.length) {
      found++;
      console.log(`${slug} | ${head} | repeated: ${same.join(", ")}`);
    }
  }
}
console.log(`${found} entries repeat their deal box`);
process.exitCode = found ? 1 : 0;
