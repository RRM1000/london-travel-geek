// Borough Market from OpenStreetMap: buildings with heights, the market's halls and roofs, the railway
// viaducts, streets, Southwark Cathedral, the river edge, and every shop, stall and café node.
// Writes osm-bm.json in the current folder. Run once; build-bm.mjs reads it.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.5025,-0.0965,51.5090,-0.0855";
const q = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["highway"](${b}); way["railway"](${b}); way["bridge"](${b}); way["man_made"="bridge"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["tourism"](${b}); nwr["craft"](${b});
  nwr["indoor"](${b}); nwr["railway"~"station|subway_entrance|platform"](${b}); nwr["public_transport"](${b});
  nwr["place"](${b}); nwr["landuse"](${b}); nwr["leisure"](${b}); nwr["historic"](${b});
  way["natural"="water"](${b}); way["area:highway"](${b});
);
out geom tags;`;
for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]) {
  let t;
  try {
    const r = await fetch(host, { method: "POST", signal: AbortSignal.timeout(200000), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
    t = await r.text();
  } catch (e) { console.log(host, "failed:", e.message); continue; }
  if (!t.startsWith("{")) { console.log(host, "failed:", t.slice(0, 120)); continue; }
  fs.writeFileSync("osm-bm.json", t);
  console.log("osm-bm.json", JSON.parse(t).elements.length, "elements,", Math.round(t.length / 1024), "kB");
  process.exit(0);
}
throw new Error("Overpass failed");
