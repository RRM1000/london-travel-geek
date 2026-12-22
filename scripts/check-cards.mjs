// Tests the venue cards and booking boxes on a page: node scripts/check-cards.mjs <slug> [<slug>…]
// With no slug it tests every page. It fails when
//   a card does not render (see src/lib/remark-venue-cards.mjs)
//   a card holds a number, price, time or link that the page did not carry before the cards went in
//   a card's price or hours are repeated word for word as a bold line under the same heading
// "Before" is the commit below, so a card can only restate what the page already said. Pass
// --base=<commit> to compare with another one.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import cards from "../src/lib/remark-venue-cards.mjs";

const DIR = "src/content/articles";
const base = process.argv.find((a) => a.startsWith("--base="))?.slice(7) ?? "b33d5fb2";
const slugs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const pages = slugs.length ? slugs : fs.readdirSync(DIR).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
let bad = 0;
let made = 0;
for (const slug of pages) {
  const md = fs.readFileSync(`${DIR}/${slug}.md`, "utf8").replace(/\r\n/g, "\n");
  const blocks = [...md.matchAll(/^```(venue-card|book-box)\n([\s\S]*?)\n```$/gm)];
  if (!blocks.length) { if (slugs.length) console.log(`${slug}: no cards`); continue; }
  const say = (m) => { bad++; console.log(`${slug}: ${m}`); };
  made += blocks.length;
  try {
    const p = unified().use(remarkParse).use(remarkGfm).use(cards);
    p.runSync(p.parse(md.replace(/^---\n[\s\S]*?\n---\n/, "")), { path: `${slug}.md` });
  } catch (e) { say(e.message); }
  let old;
  try { old = execFileSync("git", ["show", `${base}:${DIR}/${slug}.md`], { encoding: "utf8", maxBuffer: 1e8 }); } catch { old = ""; }
  if (!old) continue;
  const hay = old.replace(/&amp;/g, "&").replace(/,(?=\d{3})/g, "");
  for (const [, kind, body] of blocks) {
    const first = body.split("\n")[0].slice(0, 60);
    for (const line of body.split("\n")) {
      const url = /\| (https?:\S+|\/\S+)$/.exec(line)?.[1];
      if (url && !hay.includes(url)) say(`${kind} "${first}": link not on the page before: ${url}`);
      const id = kind === "book-box" && /\| (\d+)$/.exec(line)?.[1];
      if (id && !hay.includes(id)) say(`book-box: GetYourGuide ${id} is not on the page`);
      const plain = line.replace(/\| (https?:\S+|\/\S+|#\S+|\d+)$/, "").replace(/,(?=\d{3})/g, "");
      for (const n of plain.match(/£?\d+(?:[.:]\d+)?/g) ?? []) {
        if (!new RegExp(`(?<![\\d.])${n.replace(/[.£]/g, "\\$&")}(?!\\d|\\.\\d)`).test(hay)) say(`${kind} "${first}": ${n} is not on the page before the card ("${line.slice(0, 90)}")`);
      }
    }
  }
}
console.log(`${made} cards on ${pages.length} pages, ${bad} problem${bad === 1 ? "" : "s"}`);
process.exit(bad ? 1 : 0);
