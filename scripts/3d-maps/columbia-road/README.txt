Columbia Road map builders. Run from a scratch folder; they write their inputs there:
  node directory-cr.mjs   (the traders' shop directory, columbiaroad.info/shops/, via its WordPress JSON)
  node osm-cr.mjs         (OpenStreetMap via Overpass; retry if the server is busy)
  node build-cr.mjs       (writes data/3d-maps/columbia-road.json)
Shops sit at their OSM shop node or building, matched to the directory by name, then by street
address. A directory shop with no OSM match, or with a different business at its address in OSM,
goes in `unplaced`. The flower stall strip is OSM's surveyed marketplace area. Our picks are in
data/3d-maps/columbia-road-picks.json, named as the guide's headings.
