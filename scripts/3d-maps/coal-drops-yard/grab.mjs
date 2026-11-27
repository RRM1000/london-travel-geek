// Fetch Living Map tiles at zoom z over a box, decode to GeoJSON, and save every feature.
// usage: node grab.mjs <z> <out.json>
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://londontravelgeek.co.uk)";
const z = Number(process.argv[2]);
const out = process.argv[3];
const BOX = { s: 51.5332, n: 51.5392, w: -0.1305, e: -0.1215 };
const n = 2 ** z;
const tx = (lon) => Math.floor(((lon + 180) / 360) * n);
const ty = (lat) => Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
const feats = [];
for (let x = tx(BOX.w); x <= tx(BOX.e); x++) for (let y = ty(BOX.n); y <= ty(BOX.s); y++) {
  const url = `https://prod.cdn.livingmap.com/tiles/kings_cross/${z}/${x}/${y}.pbf?lang=en-GB`;
  const r = await fetch(url, { headers: { "User-Agent": UA, Origin: "https://map.kingscross.co.uk", Referer: "https://map.kingscross.co.uk/" } });
  if (!r.ok) { console.log(url, r.status); continue; }
  const t = new VectorTile(new Pbf(Buffer.from(await r.arrayBuffer())));
  let c = 0;
  for (const [layer, L] of Object.entries(t.layers)) for (let i = 0; i < L.length; i++) {
    const g = L.feature(i).toGeoJSON(x, y, z);
    g.properties._layer = layer; g.properties._tile = `${x}/${y}`;
    feats.push(g); c++;
  }
  console.log(`${z}/${x}/${y}: ${c}`);
  await new Promise((res) => setTimeout(res, 150));
}
fs.writeFileSync(out, JSON.stringify({ type: "FeatureCollection", features: feats }));
console.log("total", feats.length);
