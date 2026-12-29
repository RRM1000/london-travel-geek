// Fails the build if a Ticketmaster affiliate address reaches any built file. Bots open every
// address they find in a page, and Impact counts each one as a click (src/lib/ticketmaster.mjs).
import fs from "node:fs";
import path from "node:path";
const bad = [];
let files = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.(html|json|js|css|xml|txt|webmanifest)$/.test(e.name)) {
      files++;
      if (/evyy(\.|%2E)net/i.test(fs.readFileSync(f, "utf8"))) bad.push(f);
    }
  }
})("dist");
if (bad.length) {
  console.error(`check-hidden-affiliate: ${bad.length} built file(s) contain the Ticketmaster affiliate address:\n  ${bad.slice(0, 20).join("\n  ")}`);
  process.exit(1);
}
console.log(`Ticketmaster affiliate address: in none of ${files} built files`);
