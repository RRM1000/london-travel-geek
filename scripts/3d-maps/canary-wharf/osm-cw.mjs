// Canary Wharf and West India Quay from OpenStreetMap: buildings with heights, docks, streets,
// shops and restaurants with their levels, indoor mall features, stations.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://londontravelgeek.co.uk)";
const b = "51.4985,-0.0290,51.5090,-0.0120";
const q = `[out:json][timeout:120];
(
  way["building"](${b}); relation["building"](${b}); way["building:part"](${b});
  way["natural"="water"](${b}); relation["natural"="water"](${b}); way["waterway"](${b});
  way["highway"](${b});
  nwr["shop"](${b}); nwr["amenity"](${b}); nwr["leisure"](${b}); nwr["tourism"](${b});
  nwr["indoor"](${b}); nwr["railway"~"station|subway_entrance|platform"](${b}); nwr["public_transport"](${b});
  way["landuse"~"grass"](${b});
);
out geom tags;`;
for (const host of ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]) {
  const r = await fetch(host, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
  const t = await r.text();
  if (!t.startsWith("{")) { console.log(host, "failed:", t.slice(0, 80)); continue; }
  fs.writeFileSync("osm-cw.json", t);
  const j = JSON.parse(t);
  const el = j.elements, T = (e) => e.tags || {};
  const named = el.filter((e) => T(e).name && (T(e).shop || ["restaurant", "cafe", "fast_food", "bar", "pub"].includes(T(e).amenity)));
  console.log("elements", el.length);
  console.log("buildings", el.filter((e) => T(e).building).length, "with height", el.filter((e) => T(e).building && (T(e).height || T(e)["building:levels"])).length, "parts", el.filter((e) => T(e)["building:part"]).length);
  console.log("named shops/food", named.length, "with level", named.filter((e) => T(e).level !== undefined).length, "as outlines", named.filter((e) => e.type !== "node").length);
  console.log("indoor", el.filter((e) => T(e).indoor).length, Object.entries(el.filter((e) => T(e).indoor).reduce((a, e) => ((a[T(e).indoor] = (a[T(e).indoor] || 0) + 1), a), {})));
  console.log("levels used", [...new Set(named.map((e) => T(e).level))].join(" "));
  for (const n of ["Ledger", "Canada Place", "Cabot Place", "Jubilee Place", "Crossrail Place", "One Canada Square"]) console.log(" ", n, el.filter((e) => (T(e).name || "").includes(n)).map((e) => `${e.type}/${e.id} ${T(e).name} [${T(e).building || T(e).amenity || T(e).shop || T(e).indoor || ""}] h=${T(e).height || ""}`).slice(0, 4).join(" | "));
  break;
}
