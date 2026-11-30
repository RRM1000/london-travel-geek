// Writes the restaurant tables in the what-to-book-in-advance guide from
// data/booking-windows.json, between <!-- booking-windows:NAME --> and
// <!-- /booking-windows:NAME --> markers. Edit the JSON, run this, then
// scripts/db/sync-booking-windows.mjs --write so the database matches.
//
//   node scripts/write-booking-windows.mjs
import fs from "node:fs";

const data = JSON.parse(fs.readFileSync("data/booking-windows.json", "utf8"));
const FILE = "src/content/articles/what-to-book-in-advance-london.md";

const link = (e) => (e.article ? `[${e.name}](/articles/${e.article}/)` : `[${e.name}](${e.source})`);
const cell = (s) => String(s ?? "").replace(/\|/g, "/").trim();
const dot = (s) => (s ? (/[.!?]$/.test(s) ? s : s + ".") : "");

const tables = {
  release: [
    "| Restaurant | Area | Bookings open | Good to know |",
    "| --- | --- | --- | --- |",
    ...data.release.map((e) => `| ${link(e)} | ${cell(e.area)} | ${cell(e.opens)} | ${cell(dot(e.note))} |`),
  ],
  rolling: [
    "| Restaurant | Area | Bookings open | Good to know |",
    "| --- | --- | --- | --- |",
    ...[...data.rolling]
      .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
      .map((e) => `| ${link(e)} | ${cell(e.area)} | ${cell(e.opens)} | ${cell(dot(e.note))} |`),
  ],
  walkin: data.walkIn.map((e) => `- **${link(e)}:** ${e.how}`),
};

let s = fs.readFileSync(FILE, "utf8");
const nl = s.includes("\r\n") ? "\r\n" : "\n";
for (const [name, lines] of Object.entries(tables)) {
  const re = new RegExp(`(<!-- booking-windows:${name} -->)[\\s\\S]*?(<!-- /booking-windows:${name} -->)`);
  if (!re.test(s)) throw new Error(`no markers for ${name} in ${FILE}`);
  s = s.replace(re, `$1${nl}${nl}${lines.join(nl)}${nl}${nl}$2`);
}
fs.writeFileSync(FILE, s);
console.log(`wrote ${data.release.length} set-release, ${data.rolling.length} rolling, ${data.walkIn.length} walk-in rows`);
