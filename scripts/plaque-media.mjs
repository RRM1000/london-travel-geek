// Looks up the author, licence and thumbnail of every Wikimedia Commons photo
// that public/plaques.json names, and writes public/plaque-media.json. The
// plaques map shows a photo only when it has an entry here, so every picture on
// the map carries its credit.
//
//   node scripts/plaque-media.mjs
//
// Free: about 70 requests to the Commons API, 50 files each, one at a time.
import fs from "node:fs";

const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const { plaques } = JSON.parse(fs.readFileSync("public/plaques.json", "utf8"));
const files = [...new Set(plaques.flatMap((p) => [p.photo, p.portrait]).filter(Boolean))].sort();
const text = (html) =>
  (html ?? "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
const OPEN = /^(cc0|cc[ -]by|public domain|pd|no restrictions|ogl|fal|attribution|gfdl)/i;

const media = {};
let missing = 0, closed = 0;
for (let i = 0; i < files.length; i += 50) {
  const batch = files.slice(i, i + 50);
  const body = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", prop: "imageinfo", redirects: "1",
    iiprop: "url|extmetadata", iiurlwidth: "500", iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl",
    titles: batch.map((f) => `File:${f}`).join("|"),
  });
  const res = await fetch("https://commons.wikimedia.org/w/api.php", { method: "POST", headers: { "user-agent": UA }, body });
  if (!res.ok) throw new Error(`Commons said ${res.status}`);
  const { query } = await res.json();
  const from = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map((r) => [r.from, r.to]));
  const pages = new Map(query.pages.map((p) => [p.title, p]));
  for (const f of batch) {
    let title = `File:${f}`;
    for (let n = 0; n < 3 && from.has(title); n++) title = from.get(title);
    const info = pages.get(title)?.imageinfo?.[0];
    if (!info) { missing++; continue; }
    const licence = text(info.extmetadata?.LicenseShortName?.value);
    if (!OPEN.test(licence)) { closed++; continue; }
    media[f] = {
      src: info.thumburl.replace(/\?.*$/, ""),
      by: text(info.extmetadata?.Artist?.value).slice(0, 80) || "Unknown author",
      lic: licence,
    };
  }
  await new Promise((r) => setTimeout(r, 300));
}
fs.writeFileSync("public/plaque-media.json", JSON.stringify(media) + "\n");
console.log(`${files.length} files: ${Object.keys(media).length} with a credit, ${missing} gone from Commons, ${closed} without an open licence`);
console.log(`${Math.round(fs.statSync("public/plaque-media.json").size / 1024)} KB`);
