// Columbia Road from OpenStreetMap: buildings with heights and addresses, streets, shops, cafés,
// pubs and stations, from Hackney Road down to the Boundary Estate. Writes osm-cr.json in the
// current folder. Run once; build-cr.mjs reads it.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.5262,-0.0800,51.5338,-0.0615";
const q = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["highway"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["craft"](${b}); nwr["office"](${b});
  nwr["addr:housenumber"](${b});
  nwr["railway"~"station|rail|subway_entrance"](${b}); nwr["public_transport"="station"](${b});
  way["leisure"~"park|garden|playground"](${b}); way["landuse"~"grass"](${b});
);
out geom tags;`;
for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]) {
  let t;
  try {
    const r = await fetch(host, { method: "POST", signal: AbortSignal.timeout(200000), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
    t = await r.text();
  } catch (e) { console.log(host, "failed:", e.message); continue; }
  if (!t.startsWith("{")) { console.log(host, "failed:", t.slice(0, 120)); continue; }
  fs.writeFileSync("osm-cr.json", t);
  console.log("osm-cr.json", JSON.parse(t).elements.length, "elements,", Math.round(t.length / 1024), "kB");
  process.exit(0);
}
throw new Error("Overpass failed");
