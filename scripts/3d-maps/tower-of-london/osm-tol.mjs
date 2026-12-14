// The Tower of London from OpenStreetMap: the curtain walls, towers and White Tower with their
// heights, the moat, Tower Bridge and the river, the entrance, ticket office, toilets and cafés,
// and the named places inside. Writes osm-tol.json and thames-tol.json in the current folder.
// Run once; build-tol.mjs reads both.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.5030,-0.0830,51.5120,-0.0690";
const main = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["man_made"](${b}); way["barrier"~"wall|city_wall"](${b}); way["historic"](${b}); node["historic"](${b});
  way["natural"="water"](${b}); way["waterway"](${b}); way["water"](${b});
  way["highway"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["leisure"](${b}); nwr["tourism"](${b});
  nwr["railway"~"station|subway_entrance"](${b}); nwr["public_transport"="station"](${b});
  way["landuse"~"grass"](${b}); nwr["place"](${b}); nwr["entrance"](${b});
);
out geom tags;`;
// The Thames is one huge multipolygon; fetch its outer ways whole so build-tol can close and clip it.
const river = `[out:json][timeout:180];
rel["water"="river"](${b})->.r;
way(r.r:"outer")(51.4990,-0.0900,51.5150,-0.0620);
out geom;`;
async function overpass(q, file) {
  for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]) {
    let t;
    try {
      const r = await fetch(host, { method: "POST", signal: AbortSignal.timeout(200000), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
      t = await r.text();
    } catch (e) { console.log(host, "failed:", e.message); continue; }
    if (!t.startsWith("{")) { console.log(host, "failed:", t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 300)); continue; }
    fs.writeFileSync(file, t);
    console.log(file, JSON.parse(t).elements.length, "elements,", Math.round(t.length / 1024), "kB");
    return;
  }
  throw new Error("Overpass failed for " + file);
}
if (!fs.existsSync("osm-tol.json")) await overpass(main, "osm-tol.json");
await overpass(river, "thames-tol.json");
