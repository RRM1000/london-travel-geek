// Fetch the canal and gasholder multipolygons with member geometry, plus gasholder ways nearby.
import fs from "node:fs";
const UA = "LondonTravelGeek/1.0 (+https://londontravelgeek.co.uk)";
const q = `[out:json][timeout:90];
(relation(3297055); relation(16139881); relation(7972217);)->.r; (.r; way(r.r);
 way["man_made"~"gasometer|gas_holder"](51.5325,-0.1315,51.5398,-0.1205);
 way["building"="roof"](51.5325,-0.1315,51.5398,-0.1205);
);
out geom tags;`;
const r = await fetch("https://maps.mail.ru/osm/tools/overpass/api/interpreter", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
const j = await r.json();
fs.writeFileSync("osm-rel.json", JSON.stringify(j));
for (const e of j.elements) console.log(e.type, e.id, JSON.stringify(e.tags).slice(0, 160), e.members ? e.members.map((m) => `${m.role}:${m.geometry?.length ?? 0}`).join(" ") : (e.geometry?.length ?? 0));
