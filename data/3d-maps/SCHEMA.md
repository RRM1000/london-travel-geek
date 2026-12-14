# 3D venue map data

One file per venue: `data/3d-maps/<slug>.json`. The Three.js viewer reads it as is.
Slugs: `westfield-stratford-city`, `westfield-london`, `camden-market`, `coal-drops-yard`, `canary-wharf`, `south-bank`, `battersea-power-station`.

All positions are WGS84 `[lon, lat]` (GeoJSON order). The viewer projects them to metres.
Never invent a position. A shop whose unit cannot be placed from a source goes in `unplaced`.

```json
{
  "slug": "westfield-stratford-city",
  "name": "Westfield Stratford City",
  "checkedAt": "2026-11-25",
  "sources": [{ "label": "Westfield store directory", "url": "https://..." }],
  "levels": [
    { "id": "L0", "name": "Ground", "order": 0 },
    { "id": "L1", "name": "Level 1", "order": 1 }
  ],
  "outlines": [
    { "level": "L0", "kind": "building", "polygon": [[lon, lat], ...] },
    { "level": "L0", "kind": "mall", "polygon": [[lon, lat], ...] }
  ],
  "units": [
    {
      "name": "Apple",
      "category": "Electronics",
      "level": "L0",
      "unit": "SU1234",
      "polygon": [[lon, lat], ...],
      "point": [lon, lat],
      "url": "https://the centre's own page for this shop",
      "positionSource": "osm | westfield-plan | camden-map"
    }
  ],
  "facilities": [
    { "type": "toilets | entrance | station | car-park | lift | escalator | info | baby-change | atm",
      "name": "Toilets", "level": "L0", "point": [lon, lat] }
  ],
  "unplaced": [{ "name": "Shop", "level": "L1", "unit": "SU99", "reason": "short note for us, never printed" }]
}
```

Rules:
- `polygon` if the unit outline is known (OSM building:part / indoor=room / shop area); otherwise `point`. Both is fine.
- `kind` for outlines: `building` (outer walls of that level), `mall` (walkable concourse / corridor), `open` (outdoor yard or street within a market), `water` (canal).
- Categories, one of: Fashion, Shoes & Accessories, Beauty & Health, Electronics, Home, Department Store, Sports, Kids & Toys, Food & Drink, Groceries, Entertainment, Services, Jewellery, Gifts & Books, Market Stall.
- `level` ids must match `levels`.
- `levels[].underground` (optional): a level below the street, hidden in the true-height view.
- `streetLevel` (optional, top level): the level at street height. In the true-height view, water and station markers draw on it only, so docks repeated on every level do not stack.
- `facades` (optional, top level): draw context buildings with window façades instead of plain blocks. A building is glass when OSM says glass or metal, or when it is 40 m or taller; brick when OSM says brick; stone otherwise. Building `colour`, `material` and `roof` carry OSM's building:colour, building:material and roof:colour. The glass and the docks reflect a painted sky.
- `levels[].elevation` (optional, metres): when every level has one, the all-levels button becomes a true-height 3D view named by `allName`. Shops hide in it until one is chosen.
- `defaultView` (optional, top level): `"all"` opens the map on the all-levels (true-height 3D) view instead of the busiest level.
- `interior3d` (optional, top level): a building outline `[[lon, lat], ...]`. Shops whose centre is inside it stay visible in the true-height view, at their floor's elevation, so readers see into a see-through building.

## 3D layer (optional, inside `context`)

Drawn only in the true-height view; single levels show flat footprints instead. Heights are metres above the main level.
- `buildings`: `{ polygon, height, base }` plain massing, usually from OSM `height` or `building:levels`.
- `surfaces`: `{ kind: "slate" | "brick" | "glass", strip: [lineA, lineB] }`, a band between two lines of `[lon, lat, h]` with equal point counts (roofs).
- `tris`: `{ kind, pts: [p, p, p] }` single triangles (gable ends).
- `walls`: `{ kind, base, top, ring }` vertical walls; a ring point's third value overrides `top`. Brick walls carry an arcade.
- `buildings[].seeThrough` (optional): with `facades`, the building draws translucent (walls and a faint roof), so the floors and shops inside show.
- `chimneys`: `{ centre, radius, height, base?, colour?, lift? }` slightly tapering fluted white columns with a darker band and rim at the top; `height` is the top, `base` where the column starts (a roof). `lift: { from, top }` draws a lift shaft inside from `from` to the top and a glass cab on the rim up to `top`, and makes that chimney translucent so the shaft shows.
- `labels[].height` (optional, metres): lift a label to the top of something tall, such as a chimney.
- `labels[].view` (optional): `"3d"` or `"levels"` shows the label in that view only.
- Pointer labels: `dir` is a compass direction (up = north). The arrow turns with the map, so it still points the right way when the view is rotated or opens from another side.
- `home` (optional, top level): `{ centre, span?, azimuth? }` the opening view: where it looks, how many metres it takes in, and the bearing it looks from in degrees (0 = from the south, 180 = from the north).
- `gasholders`: `{ centre, radius, height, columns, tiers, base, core?, park? }` iron guide frames, with flats (`core`) or a lawn (`park`).

`coal-drops-yard.json` is generated by `build-cdy.mjs` and `build-cdy-3d.mjs` (King's Cross estate map tiles plus OSM). Shed spans and heights are estimates from photos.

`canary-wharf.json` is generated by `scripts/3d-maps/canary-wharf/`: `grab-cw.mjs 18 lm-cw.json` fetches the estate's own map tiles (Living Map, map.canarywharf.com), `osm-cw.mjs` fetches OpenStreetMap, and `build-cw.mjs` (with `lm-cw.mjs`) combines them. Inside the estate's regions, shops, concourses, toilets, lifts and cash machines come from the estate map, each shop with its real outline and level; OpenStreetMap supplies the towers, docks, streets, stations and the places outside the estate, such as West India Quay.

`battersea-power-station.json` is generated by `scripts/3d-maps/battersea-power-station/`: `mappedin-bps.mjs` fetches the estate's own map (batterseapowerstation.co.uk/map/, run on Mappedin) and the operator's retailer page links, `osm-bps.mjs` fetches OpenStreetMap, and `build-bps.mjs` combines them. Shops, restaurants, toilets and lifts come from the estate map with their real outlines and floors; the Power Station's walls, chimneys and heights, the streets, railway and river from OpenStreetMap. Floor heights inside (0, 4.5 and 9 m) are estimates. Walking times on the pointer labels are shortest paths over OSM footways at 80 m a minute.

`covent-garden.json` is generated by `scripts/3d-maps/covent-garden/`: `mappedin-cg.mjs` fetches the estate's own map (coventgarden.london/map-of-covent-garden, run on Mappedin) and its brand-directory links, `osm-cg.mjs` fetches OpenStreetMap from Overpass (or `osm-api-cg.mjs` from the main OSM API in tiles, when every Overpass server is busy), and `build-cg.mjs` combines them. Shops and restaurants come from the estate map with their outlines, the Market Building's sunken courtyard as its own level; OpenStreetMap supplies the buildings, streets, the Piazza, the Tube stations and entrances, and the named places in streets the estate map does not cover. A place inside an estate outline is never taken from OpenStreetMap.

`tower-of-london.json` is generated by `scripts/3d-maps/tower-of-london/`: `osm-tol.mjs` fetches OpenStreetMap and `build-tol.mjs` builds the map. Everything is placed from OpenStreetMap; the outer curtain wall has no mapped height, so it is drawn at an estimated 6 m. The Wall Walk is unplaced.

`greenwich.json` is generated by `scripts/3d-maps/greenwich/`: `osm-gw.mjs` fetches OpenStreetMap and ground heights, `build-gw.mjs` builds the map. The viewer has no terrain, so the climb to the Observatory (about 35 m, 12 minutes from Cutty Sark DLR over OSM paths at 80 m a minute) is a pointer label.
