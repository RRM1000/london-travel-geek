// Fails the build on a booking or website button that opens a page's code instead of a page. A crawl once
// stored stylesheets as booking links, and nine restaurants had a Book button that opened one.
import fs from "node:fs";
const asset = /\.(css|js|mjs|json|xml|svg|png|jpe?g|gif|webp|ico|woff2?)(\?|%|#|$)/i;
const bad = [];
for (const f of fs.readdirSync("src/data").filter((f) => f.endsWith(".json"))) {
  for (const [, key, url] of fs.readFileSync(`src/data/${f}`, "utf8").matchAll(/"(bookingUrl|website|affiliateUrl)":\s*"(https?:[^"]+)"/g)) {
    if (asset.test(url)) bad.push(`${f}  ${key}  ${url}`);
  }
}
if (bad.length) {
  console.error(`check-booking-links: ${bad.length} button(s) open a file, not a page:\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
console.log("booking links: all open a page");
