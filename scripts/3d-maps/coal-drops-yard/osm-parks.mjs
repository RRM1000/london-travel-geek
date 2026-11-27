// Green spaces (parks, gardens, nature reserve, grass) and the two main-line stations round Coal Drops Yard.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://londontravelgeek.co.uk)";
const b = "51.5310,-0.1320,51.5400,-0.1205";
const q = `[out:json][timeout:90];
(
  way["leisure"~"^(park|garden|nature_reserve)$"](${b}); relation["leisure"~"^(park|garden|nature_reserve)$"](${b});
  way["landuse"~"^(grass|forest)$"](${b}); way["natural"~"^(wood|scrub|wetland)$"](${b});
  node["railway"="station"](${b}); node["public_transport"="station"](${b});
  way["railway"="station"](${b}); way["building"="train_station"](${b});
);
out geom tags;`;
const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
const j = await r.json();
fs.writeFileSync("osm-parks.json", JSON.stringify(j));
for (const e of j.elements) if (e.tags?.name) console.log(e.type, e.id, e.tags.name, "|", e.tags.leisure || e.tags.railway || e.tags.building || e.tags.natural || "", e.lat ?? "", e.lon ?? "", e.geometry?.length ?? "", e.members?.length ?? "");
