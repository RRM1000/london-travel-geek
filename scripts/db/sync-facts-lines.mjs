// Refreshes the italic facts line under a venue's heading from the database, one venue at a time.
//
// scripts/sync-article-facts.mjs rebuilds a whole line from the Sheet and only knows headings that are exactly the
// venue's name. Most guides head an entry "The Baring, Islington" and carry a citation count and a booking link in the
// line, so this changes only what the database holds and leaves the rest of the line alone:
//
//   the price band   from places.price_band
//   the place        the part after the price: attributes "Facts Line".place, else the nearest station (with --place)
//   the hours        the part that holds a time of day: attributes "Facts Line".hours
//   the walk         the part that says how far the station is: attributes "Facts Line".walk
//   the postcode     wherever one is printed: places.postcode (with --postcode: a guide may list another branch)
//   the whole line    attributes "Facts Line".guides["<guide>"], a list of parts, where a price or date changes too
//   the booking link the [book a table](...) part, from places.booking_url (with --link)
//
//   node scripts/db/sync-facts-lines.mjs <guide> "<Venue>" ["<Venue>" ...] [--place] [--link] [--postcode] [--heading="<text>"] [--write]
//
// --heading finds the entry when the guide's heading starts differently from the database name.
//
// Run it from a folder with work/.env (see lib.mjs). LTG_SITE names the site folder when that is somewhere else.
import fs from "node:fs";
import path from "node:path";
import { connect } from "./lib.mjs";

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const [guide, ...venues] = args.filter((a) => !a.startsWith("--"));
if (!guide || !venues.length) { console.error('usage: sync-facts-lines.mjs <guide> "<Venue>" [...] [--place] [--write]'); process.exit(1); }

const file = path.join(process.env.LTG_SITE ?? ".", "src/content/articles", `${guide}.md`);
const raw = fs.readFileSync(file, "utf8");
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
const lines = raw.split(/\r?\n/);
const client = await connect();
let changed = 0, failed = 0;

const headingArg = args.find((a) => a.startsWith("--heading="))?.slice(10);

for (const venue of venues) {
  const wanted = (headingArg ?? venue).toLowerCase().replace(/^the /, "");
  const { rows: [row] } = await client.query(
    `select id, name, price_band, postcode, booking_url, nearest_station, attributes->'Facts Line' as line from places
     where lower(name) = lower($1) and duplicate_of is null and (category <> 'hotel' or attributes->'Facts Line'->'guides' ? $2)
     order by (attributes->'Facts Line'->'guides' ? $2) desc nulls last, recommended desc, id limit 1`, [venue, guide]);
  const h = lines.findIndex((l) => /^#{2,4} /.test(l) && l.replace(/^#+ (\d+\. )?/, "").toLowerCase().replace(/^the /, "").startsWith(wanted));
  const end = lines.findIndex((l, i) => i > h && /^#{1,4} /.test(l));
  // A photo caption is italic too: the facts line is the one with separators.
  const at = h < 0 ? -1 : lines.findIndex((l, i) => i > h && (end < 0 || i < end) && /^\*[^*].* · .*\*$/.test(l.trim()));
  if (!row || at < 0) { console.log(`  ! ${venue}: ${row ? "no facts line in the guide" : "not in the database"}`); failed++; continue; }

  const held = row.line?.guides?.[guide];
  const parts = held ? [...held] : lines[at].trim().slice(1, -1).split(" · ");
  const priced = /^£+(–£+)?$/.test(parts[0]);
  if (!held && priced && row.price_band) parts[0] = row.price_band;
  const place = held ? null : row.line?.place ?? (flags.has("--place") ? row.nearest_station : null);
  if (place) parts[priced ? 1 : 0] = place;
  if (!held && row.line?.hours) {
    const t = parts.findIndex((p) => !p.includes("](") && /\b(noon|midnight|\d{1,2}(\.\d\d)?(am|pm))\b/.test(p));
    if (t >= 0) parts[t] = row.line.hours;
  }
  if (!held && row.line?.walk) {
    const w = parts.findIndex((p) => / min(utes?)? from /.test(p));
    if (w >= 0) parts[w] = row.line.walk;
  }
  if (flags.has("--postcode") && row.postcode) parts.forEach((p, i) => { if (!p.includes("](")) parts[i] = p.replace(/\b[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}\b/, row.postcode); });
  if (flags.has("--link") && row.booking_url) parts.forEach((p, i) => { parts[i] = p.replace(/^\[(book a table|reserve)\]\([^)]*\)$/, `[$1](${row.booking_url})`); });
  const next = `*${parts.join(" · ")}*`;
  if (next === lines[at].trim()) { console.log(`  = ${venue}`); continue; }
  console.log(`  ${venue}\n    - ${lines[at].trim().slice(0, 150)}\n    + ${next.slice(0, 150)}`);
  lines[at] = next; changed++;
}
await client.end();
if (changed && flags.has("--write")) fs.writeFileSync(file, lines.join(eol));
console.log(`${guide}: ${changed} changed${changed && !flags.has("--write") ? " (dry run)" : ""}`);
if (failed) process.exitCode = 1;
