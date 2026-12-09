// The Columbia Road traders' own shop directory (columbiaroad.info/shops/, a WordPress "portfolio"
// post type). Writes directory-cr.json in the current folder: name, page and street address of
// every shop that gives one. Run once; build-cr.mjs reads it.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const all = [];
for (let page = 1; page < 5; page++) {
  const r = await fetch(`https://columbiaroad.info/wp-json/wp/v2/portfolio?per_page=100&page=${page}&_fields=slug,title,link,content`, { headers: { "User-Agent": UA } });
  if (!r.ok) break;
  const j = await r.json();
  if (!Array.isArray(j) || !j.length) break;
  all.push(...j);
  if (j.length < 100) break;
}
const ent = (s) => s.replace(/&#8217;|&#039;/g, "'").replace(/&#038;|&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#8211;/g, "-");
const out = [];
for (const p of all) {
  const text = ent(p.content.rendered.replace(/<[^>]+>/g, " ").replace(/\[[^\]]*\]/g, " ")).replace(/\s+/g, " ");
  const m = text.match(/\b(?:Unit\s+)?(\d+[A-Za-z]?),?\s+(Columbia Road|Ezra St(?:reet)?(?: Yard)?|Horatio Street)\b/i);
  out.push({
    name: ent(p.title.rendered).trim(),
    slug: p.slug,
    url: p.link,
    ...(m ? { number: m[1].toUpperCase(), street: /ezra/i.test(m[2]) ? (/yard/i.test(m[2]) || /^Unit/i.test(m[0]) ? "Ezra Street Yard" : "Ezra Street") : m[2].replace(/\b\w/g, (c) => c.toUpperCase()) } : {}),
  });
}
fs.writeFileSync("directory-cr.json", JSON.stringify(out, null, 1));
console.log(out.length, "shops,", out.filter((s) => s.number).length, "with an address");
