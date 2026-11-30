// Writes data/booking-windows.json into the places table: a plain-English line in
// attributes 'Booking Requirements' (what the booking_and_prices view shows) and the
// structured rule in attributes 'bookingWindow'. Rows without a place id are skipped.
// A walk-in-only venue also loses any booking link we held for it, because a booking
// button on a place that takes no bookings is wrong (Koya Soho had two).
//
//   node scripts/db/sync-booking-windows.mjs            # dry run: prints what would change
//   node scripts/db/sync-booking-windows.mjs --write
//
// Run from the main checkout (credentials live in work/.env) with this path pointing at the worktree.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, "../../data/booking-windows.json"), "utf8"));
const WRITE = process.argv.includes("--write");

const rows = [];
const add = (e, kind, text, extra = {}) => {
  if (!e.id) return;
  rows.push({ id: e.id, text, window: { kind, opens: e.opens ?? null, days: e.days ?? null, basis: e.basis ?? "operator", source: e.source, checked: data.checked, ...extra } });
};
for (const e of data.release) add(e, "release", [`Bookings open ${lc(e.opens)}.`, dot(e.note)].filter(Boolean).join(" "));
for (const e of data.rolling) add(e, "rolling", [`Bookings open ${lc(e.opens)}.`, dot(e.note)].filter(Boolean).join(" "));
for (const e of data.walkIn) {
  const existing = rows.find((r) => r.id === e.id);
  if (existing) { existing.text += ` ${e.how}`; continue; }
  add(e, "walk-in", e.how, { opens: null });
}
function dot(s) { return s ? (/[.!?]$/.test(s) ? s : s + ".") : ""; }
function lc(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

const client = await connect();
const walkInOnly = data.walkIn.filter((e) => /walk-?ins? only|walk-in only|no bookings/i.test(e.how)).map((e) => e.id);
for (const r of rows) {
  const cur = (await client.query(`select name, attributes->>'Booking Requirements' req, booking_url, booking_platform from places where id = $1`, [r.id])).rows[0];
  if (!cur) { console.log("NO PLACE", r.id); continue; }
  const clearLink = walkInOnly.includes(r.id) && !data.rolling.some((e) => e.id === r.id) && (cur.booking_url || cur.booking_platform);
  console.log(`${cur.name}: ${cur.req ? `"${cur.req.slice(0, 50)}" -> ` : ""}"${r.text.slice(0, 90)}"${clearLink ? "  [booking link cleared]" : ""}`);
  if (!WRITE) continue;
  await client.query(
    `update places set attributes = coalesce(attributes,'{}'::jsonb) || jsonb_build_object('Booking Requirements', $2::text, 'bookingWindow', $3::jsonb),
       booking_url = case when $4 then null else booking_url end,
       booking_platform = case when $4 then null else booking_platform end,
       updated_at = now()
     where id = $1`,
    [r.id, r.text, JSON.stringify(r.window), Boolean(clearLink)],
  );
}
console.log(WRITE ? `wrote ${rows.length}` : `dry run: ${rows.length} rows; add --write`);
await client.end?.();
