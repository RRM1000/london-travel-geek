Coal Drops Yard map builders. Run from a scratch folder holding the fetched inputs:
  node grab.mjs 18 z18.json   (King's Cross estate map tiles; needs @mapbox/vector-tile and pbf)
  node osm.mjs; node osm-rel.mjs   (OpenStreetMap via Overpass)
  node build-cdy.mjs; node build-cdy-3d.mjs   (writes data/3d-maps/coal-drops-yard.json; needs polygon-clipping)
