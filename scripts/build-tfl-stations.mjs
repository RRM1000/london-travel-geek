// Every Tube, DLR, Elizabeth line and Overground station, from TfL's open API, for the live travel panel
// (src/components/LiveTravel.astro). Free, no key. Re-run when a station opens, closes or is renamed:
//   node scripts/build-tfl-stations.mjs
// Then node scripts/map-guide-stations.mjs decides which stations each guide shows.
import fs from "node:fs";
const UA = { "User-Agent": "LondonTravelGeek/1.0 (+https://www.londontravelgeek.co.uk)" };
const clean = (n) => n.replace(/\s*\((London|Bakerloo|H&C Line|Circle Line|Dist&Picc Line|Central|Berks|for [^)]*)\)/gi, "").replace(/\s+(Underground|DLR|Rail|ELL|Overground)?\s*Station$/i, "").replace(/\s+(Underground|DLR)$/i, "").trim();
const out = new Map();
for (const mode of ["tube", "dlr", "elizabeth-line", "overground"]) {
  const res = await fetch(`https://api.tfl.gov.uk/StopPoint/Mode/${mode}`, { headers: UA });
  if (!res.ok) throw new Error(`${mode}: ${res.status}`);
  const { stopPoints } = await res.json();
  for (const s of stopPoints) {
    if (!["NaptanMetroStation", "NaptanRailStation"].includes(s.stopType) || !s.modes?.includes(mode)) continue;
    const name = clean(s.commonName), key = s.hubNaptanCode || s.naptanId;
    const e = out.get(key) ?? { name, lat: +s.lat.toFixed(5), lon: +s.lon.toFixed(5), hub: s.hubNaptanCode || undefined, ids: [], names: [] };
    if (!e.ids.includes(s.naptanId)) e.ids.push(s.naptanId);
    if (!e.names.includes(name)) e.names.push(name);
    out.set(key, e);
  }
}
const list = [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync("src/data/tfl-stations.json", JSON.stringify({ generated: new Date().toISOString().slice(0, 10), stations: list }, null, 1) + "\n");
console.log(list.length, "stations");
