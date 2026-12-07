// Copies the planner's reference lists from the site's source tree into planner_assets, where the
// newsletter edge function reads them. Re-run after src/data/hotels.json or theatre-shows.json changes.
//
//   node ../ltg-review/scripts/planner/sync-assets.mjs        (run from the main checkout, for work/.env)
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const REPO = "C:/Users/rober/Projects/ltg-review";
const { connect } = await import(pathToFileURL(`${REPO}/scripts/db/lib.mjs`).href);

const keepHotel = ["slug", "name", "area", "lat", "lng", "priceBand", "typicalFrom", "website", "affiliateUrl", "zone"];
const hotels = JSON.parse(fs.readFileSync(`${REPO}/src/data/hotels.json`, "utf8")).hotels
  .map((h) => Object.fromEntries(keepHotel.filter((k) => h[k] !== undefined).map((k) => [k, h[k]])));

const today = new Date().toISOString().slice(0, 10);
const shows = JSON.parse(fs.readFileSync(`${REPO}/src/data/theatre-shows.json`, "utf8")).shows
  .filter((s) => s.location !== "Fringe" && ["Play", "Musical", "Entertainment", "Dance"].includes(s.genre) && (!s.closing || s.closing >= today))
  .map((s) => ({ slug: s.slug, name: s.name, venue: s.venue, location: s.location, genre: s.genre, popularity: s.popularity ?? null,
    from: s.firstPreview ?? s.opening ?? null, to: s.closing ?? null }));

const db = await connect();
for (const [key, data] of [["hotels", hotels], ["shows", shows]]) {
  await db.query(
    `insert into planner_assets (key, data, updated_at) values ($1, $2::jsonb, now())
     on conflict (key) do update set data = excluded.data, updated_at = now()`,
    [key, JSON.stringify(data)],
  );
  console.log(`${key}: ${data.length}`);
}
await db.end();
