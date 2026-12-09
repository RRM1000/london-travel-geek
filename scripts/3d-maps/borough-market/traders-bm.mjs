// The guide's picks from the market's own trader pages (boroughmarket.org.uk/traders/<slug>/, read
// through the site's WordPress API): the location line under the opening times, and the destination
// of the page's own "Get directions" link (an address, and on some pages a pin as !1d<lon>!2d<lat>).
// Writes traders-bm.json in the current folder; build-bm.mjs reads it.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
// Guide heading -> trader page slug (the links in the guide's facts lines).
const TRADERS = {
  "JUMA": "kubba", "The Black Pig": "the-black-pig", "Gujarati Rasoi": "gujarati-rasoi", "Horn OK Please": "horn-ok-please",
  "Shuk": "shuk", "Mei Mei": "mei-mei", "La Tua Pasta": "la-tua-pasta", "Kappacasein": "kappacasein",
  "Richard Haward's Oysters": "richard-hawards-oysters", "Porteña": "portena", "Gourmet Goat": "gourmet-goat",
  "Bread Ahead": "bread-ahead", "The Ginger Pig": "ginger-pig", "Furness Fish Markets": "furness-fish-market",
  "Monmouth Coffee Company": "monmouth-coffee-company", "The Colombian Coffee Company": "the-colombian-coffee-company",
  "Neal's Yard Dairy": "neals-yard-dairy", "Gelateria 3Bis": "gelateria-3bis",
};
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/&#8211;/g, "-").replace(/&#038;|&amp;/g, "&").replace(/&#8217;/g, "'").replace(/\s+/g, " ");
const out = {};
for (const [name, slug] of Object.entries(TRADERS)) {
  const r = await fetch(`https://boroughmarket.org.uk/wp-json/wp/v2/trader?slug=${slug}`, { headers: { "User-Agent": UA } });
  const j = await r.json();
  const h = j[0]?.content?.rendered ?? "";
  const t = text(h);
  const hours = (t.match(/Opening times (.*?) Get directions/) || [])[1] ?? "";
  const location = hours.replace(/^.*(?:\d\d:\d\d|Closed)\s*/, "").trim();
  const link = (h.match(/https:\/\/www\.google\.[^"]*/) || [])[0]?.replace(/&#038;/g, "&") ?? null;
  const pin = link && link.match(/!1d(-?\d+\.\d+)!2d(-?\d+\.\d+)/);
  const daddr = link && ((link.match(/daddr=([^&]+)/) || link.match(/\/dir\/\/([^/]+)/) || [])[1] ?? null);
  out[name] = {
    url: `https://boroughmarket.org.uk/traders/${slug}/`, title: j[0]?.title?.rendered, location,
    address: daddr ? decodeURIComponent(daddr.replace(/\+/g, " ")) : null,
    pin: pin ? [+(+pin[1]).toFixed(6), +(+pin[2]).toFixed(6)] : null,
  };
  console.log(name, "|", location, "|", out[name].address, "|", out[name].pin);
  await new Promise((res) => setTimeout(res, 600));
}
fs.writeFileSync("traders-bm.json", JSON.stringify(out, null, 1));
