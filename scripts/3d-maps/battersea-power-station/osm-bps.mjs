// Battersea Power Station and about 350 m round it from OpenStreetMap: the Power Station's walls and
// chimneys, Circus West Village, Prospect Place, Electric Boulevard, the railway into Victoria, the
// river and the bridges. Writes osm-bps.json and thames-bps.json in the current folder. Run once;
// build-bps.mjs reads both.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.4772,-0.1525,51.4862,-0.1360";
const main = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b}); relation["building:part"](${b});
  way["man_made"~"chimney|tower"](${b});
  way["natural"="water"](${b}); way["waterway"](${b});
  way["highway"](${b});
  way["railway"~"rail|light_rail"](${b});
  nwr["railway"~"station|subway_entrance"](${b}); nwr["public_transport"="station"](${b});
  nwr["indoor"](${b});
  way["leisure"~"park|garden"](${b}); way["landuse"~"grass"](${b});
  nwr["name"~"Chimney|Lift 109|Turbine|Control Room",i](${b});
);
out geom tags;`;
// The Thames is one huge multipolygon; fetch its outer ways whole so build-bps can close and clip it.
const river = `[out:json][timeout:180];
rel["water"="river"](${b})->.r;
way(r.r:"outer")(51.4700,-0.1650,51.4920,-0.1250);
out geom;`;
async function overpass(q, file) {
  // The main server turns requests away when busy; it asks for retries with a growing wait.
  const hosts = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
  for (let attempt = 0; attempt < 12; attempt++) {
    const host = hosts[attempt % hosts.length];
    if (attempt >= hosts.length) await new Promise((r) => setTimeout(r, Math.min(60000, 5000 * 2 ** Math.floor(attempt / hosts.length))));
    let t;
    try {
      const r = await fetch(host, { method: "POST", signal: AbortSignal.timeout(200000), headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
      t = await r.text();
    } catch (e) { console.log(host, "failed:", e.message); continue; }
    if (!t.startsWith("{")) { console.log(host, "failed:", t.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160)); continue; }
    fs.writeFileSync(file, t);
    console.log(file, JSON.parse(t).elements.length, "elements,", Math.round(t.length / 1024), "kB");
    return;
  }
  throw new Error("Overpass failed for " + file);
}
await overpass(main, "osm-bps.json");
await overpass(river, "thames-bps.json");
