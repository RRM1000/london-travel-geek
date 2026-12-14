// Maritime Greenwich from OpenStreetMap, the pier and the Foot Tunnel down to the Royal Observatory
// and across Greenwich Park: buildings with heights, the river, streets and footways, sights, shops,
// pubs and stations, plus the spot heights OSM carries. Writes osm-gw.json and thames-gw.json in the
// current folder. Then fetches ground heights at the foot and the top of the hill from the free
// Open Topo Data service (EU-DEM 25 m) into elev-gw.json. Run once; build-gw.mjs reads all three.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)";
const b = "51.4705,-0.0190,51.4885,0.0070";
const main = `[out:json][timeout:180];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["natural"="water"](${b}); way["waterway"](${b});
  way["highway"](${b});
  way["railway"~"rail|light_rail"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["leisure"](${b}); nwr["tourism"](${b}); nwr["historic"](${b});
  nwr["man_made"](${b}); nwr["ele"](${b});
  nwr["railway"~"station|subway_entrance"](${b}); nwr["public_transport"="station"](${b});
  way["landuse"~"grass"](${b}); nwr["natural"~"wood|scrub"](${b});
);
out geom tags;`;
const river = `[out:json][timeout:180];
rel["water"="river"](${b})->.r;
way(r.r:"outer")(51.4650,-0.0300,51.4950,0.0180);
out geom;`;
async function overpass(q, file) {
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
if (!process.argv.includes("--elev-only")) {
  await overpass(main, "osm-gw.json");
  await overpass(river, "thames-gw.json");
}
// Ground heights (EU-DEM, 25 m grid) at the bottom and top of the hill: the Cutty Sark and its DLR
// station by the river, the National Maritime Museum at the foot of the park, the General Wolfe
// statue on the summit and the Royal Observatory.
const PTS = { cuttySark: [-0.00957, 51.48286], cuttySarkDlr: [-0.01075, 51.48173], maritimeMuseum: [-0.00540, 51.48078], wolfeStatue: [-0.00081, 51.47782], observatory: [-0.00118, 51.47735] };
const url = "https://api.opentopodata.org/v1/eudem25m?locations=" + Object.values(PTS).map(([x, y]) => `${y},${x}`).join("|");
const j = await (await fetch(url, { headers: { "User-Agent": UA } })).json();
if (j.status !== "OK") throw new Error("Open Topo Data: " + JSON.stringify(j).slice(0, 200));
const out = Object.fromEntries(Object.keys(PTS).map((k, i) => [k, { point: PTS[k], elevation: Math.round(j.results[i].elevation * 10) / 10 }]));
fs.writeFileSync("elev-gw.json", JSON.stringify(out, null, 1));
console.log(out);
