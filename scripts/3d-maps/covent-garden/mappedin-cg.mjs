// The estate's own interactive map (coventgarden.london/map-of-covent-garden, run on Mappedin):
// shops and restaurants with their outlines, in the Market Building and the streets round it. Uses the
// public key the map page itself embeds. Writes the unpacked bundle to ./mappedin/ and the estate's
// brand-directory links to brand-pages.json. Run once; build-cg.mjs reads both.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const SITE = "https://www.coventgarden.london";
const get = async (u) => (await fetch(u, { headers: { "User-Agent": UA } })).text();

// The key and venue slug as the map page carries them.
const page = await get(`${SITE}/map-of-covent-garden`);
const id = page.match(/"Mappedin_Id":"([^"]+)"/)[1], key = page.match(/"Mappedin_Key":"([^"]+)"/)[1], venue = page.match(/"Mappedin_Venue":"([^"]+)"/)[1];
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

// The estate's page for each brand, from its directory.
const dir = await get(`${SITE}/directory`);
const slugs = [...new Set([...dir.matchAll(/brand-directory\/([a-z0-9-]+)/g)].map((m) => m[1]))];
fs.writeFileSync("brand-pages.json", JSON.stringify(slugs.map((s) => `${SITE}/brand-directory/${s}`), null, 1));
console.log("brand pages", slugs.length);
