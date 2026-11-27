// The South Bank from OpenStreetMap, Westminster Bridge to Tower Bridge: buildings with heights,
// the river, streets, shops and restaurants, stations. Writes osm-sb.json and thames-sb.json in
// the current folder. Run once; build-sb.mjs reads both.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.4985,-0.1240,51.5120,-0.0730";
const main = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["natural"="water"](${b}); way["waterway"](${b});
  way["highway"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["leisure"](${b}); nwr["tourism"](${b});
  nwr["indoor"](${b}); nwr["railway"~"station|subway_entrance|platform"](${b}); nwr["public_transport"](${b});
  way["landuse"~"grass"](${b});
);
out geom tags;`;
// The Thames is one huge multipolygon; fetch its outer ways whole so build-sb can close and clip it.
const river = `[out:json][timeout:180];
rel["water"="river"](${b})->.r;
way(r.r:"outer")(51.4900,-0.1300,51.5150,-0.0650);
out geom;`;
async function overpass(q, file) {
  for (const host of ["https://overpass.kumi.systems/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]) {
    let t;
    try {
      const r = await fetch(host, { method: "POST", signal: AbortSignal.timeout(200000), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
      t = await r.text();
    } catch (e) { console.log(host, "failed:", e.message); continue; }
    if (!t.startsWith("{")) { console.log(host, "failed:", t.slice(0, 120)); continue; }
    fs.writeFileSync(file, t);
    console.log(file, JSON.parse(t).elements.length, "elements,", Math.round(t.length / 1024), "kB");
    return;
  }
  throw new Error("Overpass failed for " + file);
}
await overpass(main, "osm-sb.json");
await overpass(river, "thames-sb.json");
