Borough Market map builders. Run from a scratch folder; each writes its input there:
  node osm-bm.mjs       (OpenStreetMap via Overpass: buildings, viaducts, streets, shops -> osm-bm.json)
  node traders-bm.mjs   (the market's own trader pages, via its WordPress API: area line and the
                         "Get directions" address and pin for each pick -> traders-bm.json)
  node build-bm.mjs     (writes data/3d-maps/borough-market.json)
Picks are placed from an OSM node at the trader's own address, or from the pin in the trader page's
directions link (JUMA, Richard Haward's Oysters). Picks the sources only place to an area, or where they
disagree (The Ginger Pig), are listed in unplaced. Viaduct deck heights and the market roof height are
estimates. The map's picks file is data/3d-maps/borough-market-picks.json.
