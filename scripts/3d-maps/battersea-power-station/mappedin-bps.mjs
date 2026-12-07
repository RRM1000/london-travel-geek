// The estate's own interactive map (batterseapowerstation.co.uk/map/, run on Mappedin): every shop,
// restaurant, toilet and lift with its real outline and floor. Uses the public key the map page
// itself embeds. Writes the unpacked bundle to ./mappedin/ and the operator's retailer page links
// to retailer-pages.json. Run once; build-bps.mjs reads both.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const SITE = "https://batterseapowerstation.co.uk";

// The key and venue slug as the map page carries them.
const embed = await (await fetch(`${SITE}/map-embed/`, { headers: { "User-Agent": UA } })).text();
const id = embed.match(/id:\s*"([^"]+)"/)[1], key = embed.match(/key:\s*"([^"]+)"/)[1], venue = embed.match(/venue:\s*"([^"]+)"/)[1];
const tok = await (await fetch("https://auth.mappedin.com/oauth2/token", {
  method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/json" },
  body: JSON.stringify({ grant_type: "client_credentials", client_id: id, client_secret: key }),
})).json();
const meta = await (await fetch(`https://api-gateway.mappedin.com/exports/mvf2/1/bundle?venue=${venue}&version=1.0.0`, {
  headers: { "User-Agent": UA, Authorization: `Bearer ${tok.access_token}` },
})).json();
const url = meta.perspectives?.Website?.url ?? meta.url;
const zip = Buffer.from(await (await fetch(url)).arrayBuffer());
fs.mkdirSync("mappedin", { recursive: true });
fs.writeFileSync("mappedin/bundle.zip", zip);
// Windows' own tar (bsdtar) opens zips; Git Bash's GNU tar does not.
const tar = process.platform === "win32" ? "C:/Windows/System32/tar.exe" : "unzip";
execFileSync(tar, process.platform === "win32" ? ["-xf", "bundle.zip"] : ["-o", "-q", "bundle.zip"], { cwd: "mappedin" });
console.log("mappedin bundle", Math.round(zip.length / 1024), "kB, updated", meta.updated_at);

// Operator pages for each shop and restaurant, from the directory listings.
const pages = {};
const dec = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&").replace(/&#038;/g, "&").trim();
for (const p of ["retailers", "shop", "eat-and-drink", "see-and-do"]) {
  const h = await (await fetch(`${SITE}/${p}/`, { headers: { "User-Agent": UA } })).text();
  for (const m of h.matchAll(/href="(https:\/\/batterseapowerstation\.co\.uk\/retailers\/[^"]+\/)">\s*<div class="rdbTitle">([^<]*)</g)) pages[dec(m[2])] = m[1];
}
fs.writeFileSync("retailer-pages.json", JSON.stringify(pages, null, 1));
console.log("retailer pages", Object.keys(pages).length);
