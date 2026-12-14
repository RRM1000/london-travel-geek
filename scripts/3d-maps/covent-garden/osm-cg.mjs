// Covent Garden from OpenStreetMap, Leicester Square to Drury Lane, the Strand to Seven Dials:
// buildings with heights, streets, shops and restaurants (inside the Market Building too), the
// Apple and Jubilee Market stalls, stations and their entrances. Writes osm-cg.json in the current
// folder. Run once; build-cg.mjs reads it.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.5082,-0.1312,51.5162,-0.1182";
const main = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["highway"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["leisure"](${b}); nwr["tourism"](${b}); nwr["craft"](${b});
  nwr["indoor"](${b}); nwr["railway"~"station|subway_entrance|platform"](${b}); nwr["public_transport"](${b});
  nwr["place"](${b}); nwr["historic"](${b}); nwr["man_made"](${b});
  way["landuse"~"grass"](${b});
);
out geom tags;`;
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
for (let i = 0, w = 20; ; i++, w *= 1.5) {
  try { await overpass(main, "osm-cg.json"); break; } catch (e) { if (i >= 6) throw e; console.log("retry in", Math.round(w), "s"); await new Promise((r) => setTimeout(r, w * 1000)); }
}
