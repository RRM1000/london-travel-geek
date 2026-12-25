// Lists the hotel sales CJ has for our joined hotel programmes, so new ones can
// be copied into data/hotel-offers.json. Reads only; free; prints, writes nothing.
//   node scripts/fetch-hotel-offers.mjs
// CJ_TOKEN comes from the London Theatre Geek repo's .env.local, as in ltg-earnings.
import fs from "node:fs";
try { process.loadEnvFile("C:/Users/rober/Projects/london-theatre-geek/.env.local"); } catch { /* token may be in the environment */ }
const token = process.env.CJ_TOKEN;
if (!token) { console.error("CJ_TOKEN missing"); process.exit(1); }
const PID = "101875905";
const PROGRAMMES = { "Hotels.com": "5275597", "Booking.com": "4297311" };
const known = new Set(JSON.parse(fs.readFileSync(new URL("../data/hotel-offers.json", import.meta.url), "utf8")).offers.map((o) => o.cjLinkId));
const now = new Date().toISOString().slice(0, 10);
const year = `${Number(now.slice(0, 4)) + 1}${now.slice(4)}`;
const field = (x, t) => (x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? "").replaceAll("&amp;", "&").trim();

await Promise.all(Object.entries(PROGRAMMES).map(async ([name, id]) => {
  const links = [];
  for (let page = 1, total = 1; (page - 1) * 100 < total; page++) {
    const r = await fetch(`https://link-search.api.cj.com/v2/link-search?website-id=${PID}&advertiser-ids=${id}&link-type=Text%20Link&records-per-page=100&page-number=${page}`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`CJ ${name}: HTTP ${r.status}`);
    const x = await r.text();
    total = Number(x.match(/total-matched="(\d+)"/)?.[1] ?? 0);
    links.push(...(x.match(/<link>[\s\S]*?<\/link>/g) ?? []));
  }
  // A sale has an end date within the year; an evergreen link has none, or one far off.
  const dated = links.filter((l) => { const e = field(l, "promotion-end-date").slice(0, 10); return e && e >= now && e <= year; });
  console.log(`${name}: ${links.length} text links, ${dated.length} with an end date`);
  for (const l of dated) {
    console.log(`  ${known.has(field(l, "link-id")) ? "have" : "NEW "} ${field(l, "link-id")} | ${field(l, "link-name")} | ${field(l, "description").slice(0, 120)} | ends ${field(l, "promotion-end-date").slice(0, 16)} | ${field(l, "destination")}`);
  }
}));
