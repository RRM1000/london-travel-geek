# 3D venue map data

One file per venue: `data/3d-maps/<slug>.json`. The Three.js viewer reads it as is.
Slugs: `westfield-stratford-city`, `westfield-london`, `camden-market`.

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
