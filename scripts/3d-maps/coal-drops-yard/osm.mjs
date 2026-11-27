// OSM around Coal Drops Yard: buildings and parts with heights, water, roads, rail, parks.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://londontravelgeek.co.uk)";
const bbox = "51.5325,-0.1315,51.5398,-0.1205";
const q = `[out:json][timeout:90];
(
  way["building"](${bbox}); relation["building"](${bbox});
  way["building:part"](${bbox}); relation["building:part"](${bbox});
  way["man_made"="gasometer"](${bbox});
  way["natural"="water"](${bbox}); relation["natural"="water"](${bbox}); way["waterway"="canal"](${bbox});
  way["highway"~"^(primary|secondary|tertiary|unclassified|residential|pedestrian|living_street|service|footway|path|steps|cycleway)$"](${bbox});
  way["railway"~"^(rail|subway|platform)$"](${bbox});
  way["leisure"~"^(park|garden)$"](${bbox}); way["landuse"="grass"](${bbox});
  way["place"="square"](${bbox}); way["area:highway"](${bbox});
);
out geom tags;`;
for (const m of ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass-api.de/api/interpreter"]) {
  try {
    const r = await fetch(m, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
    if (!r.ok) { console.error(m, r.status); continue; }
    const j = await r.json();
    fs.writeFileSync("osm.json", JSON.stringify(j));
    const b = j.elements.filter((e) => e.tags?.building || e.tags?.["building:part"]);
    console.log("ok", m, j.elements.length, "buildings/parts", b.length);
    for (const e of b) {
      const t = e.tags;
      if (/coal|drops|kiss|granary|gasholder|gas holder|fish|goods|western|eastern|samsung|central saint|stanley|german gym|plimsoll/i.test(JSON.stringify(t)))
        console.log(e.type, e.id, t.name || "", "|", t.building || "", t["building:part"] || "", "| h", t.height || "", "lv", t["building:levels"] || "", "minh", t.min_height || "", "minlv", t["building:min_level"] || "", "roof", t["roof:shape"] || "", t["roof:height"] || "");
    }
    process.exit(0);
  } catch (e) { console.error(m, String(e)); }
}
