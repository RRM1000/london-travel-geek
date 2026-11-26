// A 3D venue map inside an article. A paragraph reading {camden map} (or {venue map <slug>})
// becomes an empty slot; the article page renders VenueMap3D for that slug and moves it into
// the slot before the map script mounts. Data: data/3d-maps/<slug>.json, with our picks from
// data/3d-maps/<slug>-picks.json.
export const VENUE_MAP_ALIASES = { camden: "camden-market" };
const MARKER = /^\{(?:venue map ([a-z0-9-]+)|([a-z]+) map)\}$/;

/** The map slug a body asks for, or null. Used by the article page. */
export function venueMapSlug(body = "") {
  for (const line of body.split(/\r?\n/)) {
    const m = line.trim().match(MARKER);
    if (!m) continue;
    const slug = m[1] || VENUE_MAP_ALIASES[m[2]];
    if (slug) return slug;
  }
  return null;
}

export default function remarkVenueMap() {
  return (tree) => {
    tree.children = tree.children.map((node) => {
      if (node.type !== "paragraph" || node.children?.length !== 1 || node.children[0].type !== "text") return node;
      const m = node.children[0].value.trim().match(MARKER);
      const slug = m && (m[1] || VENUE_MAP_ALIASES[m[2]]);
      if (!slug) return node;
      return { type: "html", value: `<div class="venue-map-slot" data-venue-map-slot="${slug}"></div>` };
    });
  };
}
