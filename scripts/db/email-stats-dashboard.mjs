// Sign-up counts for the Geek Sites Traffic dashboard: London Travel Geek's email lists and trip planner
// (public.email_stats), and London Theatre Geek's reader accounts. Counts only, never an email address.
// Also the save buttons (live since 29 December 2026): clicks from Google Analytics, emailed lists from the
// database, group "Saves", with the most-saved names in group "Saved names".
// Writes a flat array of rows, one per list, for the dashboard's "emails" dataset.
// Run from the london-travel-geek checkout (work/.env holds DATABASE_URL):
//   node ../ltg-review/scripts/db/email-stats-dashboard.mjs <out.json>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { google } from "googleapis";
import { connect } from "./lib.mjs";
import { KEY_PATH } from "../sheets.mjs";

const out = process.argv[2] || "dashboard-emails.json";
const n = (v) => (v == null ? null : Number(v));

const ltg = await connect();
const { rows } = await ltg.query("select what, confirmed, waiting_to_confirm, unsubscribed, new_last_7_days, sort from public.email_stats order by sort");
const lists7 = (await ltg.query("select count(*) as total, count(*) filter (where created_at > now() - interval '7 days') as week from public.saved_lists where created_at >= '2026-12-29'")).rows[0];
await ltg.end();

const lists = rows.filter((r) => r.sort <= 5).map((r) => ({
  site: "ltg", what: r.what, confirmed: n(r.confirmed), waiting: n(r.waiting_to_confirm),
  unsubscribed: n(r.unsubscribed), newWeek: n(r.new_last_7_days),
}));
const planner = rows.filter((r) => r.sort > 5).map((r) => ({ site: "ltg", what: r.what, total: n(r.confirmed), newWeek: n(r.new_last_7_days) }));

// Theatre Geek: reader accounts in its own Supabase project, if its .env.local is on this computer.
let theatre = null;
const tgEnv = "C:/Users/rober/Projects/london-theatre-geek/.env.local";
if (fs.existsSync(tgEnv)) {
  const m = fs.readFileSync(tgEnv, "utf8").match(/^SUPABASE_DB_URL=(.+)$/m);
  if (m) {
    let pg;
    for (const base of [path.resolve("work", "noop.js"), path.resolve("noop.js")]) { try { pg = createRequire(base)("pg"); break; } catch {} }
    const c = new pg.Client({ connectionString: m[1].trim().replace(/^["']|["']$/g, ""), ssl: { rejectUnauthorized: false } });
    await c.connect();
    const r = (await c.query(`select count(*) as readers,
        count(*) filter (where u.email_confirmed_at is not null) as confirmed,
        count(*) filter (where u.created_at > now() - interval '7 days') as new_week,
        count(*) filter (where coalesce(p.newsletter, false) and u.email_confirmed_at is not null) as newsletter
      from auth.users u left join public.profiles p on p.user_id = u.id`)).rows[0];
    await c.end();
    theatre = { readers: n(r.readers), confirmed: n(r.confirmed), newWeek: n(r.new_week), newsletter: n(r.newsletter) };
  }
}

// Save buttons. Our own robots' screens and data-centre towns are left out, as in site-dashboard.mjs.
const at = new Date().toISOString();
let saves = [];
try {
  const auth = new google.auth.GoogleAuth({ keyFile: KEY_PATH, scopes: ["https://www.googleapis.com/auth/analytics.readonly"] });
  const ga = google.analyticsdata({ version: "v1beta", auth });
  const not = (fieldName, values) => ({ notExpression: { filter: { fieldName, inListFilter: { values } } } });
  const report = async (startDate, dimension) => (await ga.properties.runReport({ property: "properties/548094096", requestBody: {
    dateRanges: [{ startDate, endDate: "today" }], dimensions: [{ name: dimension }],
    metrics: [{ name: "eventCount" }, { name: "totalUsers" }], limit: 11,
    dimensionFilter: { andGroup: { expressions: [
      { filter: { fieldName: "eventName", inListFilter: { values: dimension === "eventName" ? ["save_item", "saved_list_share"] : ["save_item"] } } },
      not("screenResolution", ["1280x1200", "1280x1600", "1600x1600", "800x600"]),
      not("city", ["Ashburn", "Boardman", "Council Bluffs", "The Dalles", "Prineville", "Forest City"]),
    ] } },
  } })).data.rows || [];
  const count = (rows, event, i) => Number(rows.find((r) => r.dimensionValues[0].value === event)?.metricValues[i].value || 0);
  const [all, week, names] = [await report("2026-12-29", "eventName"), await report("6daysAgo", "eventName"), await report("2026-12-29", "customEvent:label")];
  const row = (id, what, total, newWeek, group = "Saves") => ({ id, site: "ltg", group, what, signedUp: total, waiting: null, unsubscribed: null, newWeek, at });
  saves = [
    row("ltg-save-clicks", "Save button clicks", count(all, "save_item", 0), count(week, "save_item", 0)),
    row("ltg-save-people", "People who saved something", count(all, "save_item", 1), count(week, "save_item", 1)),
    row("ltg-save-lists", "Lists emailed to a reader", n(lists7.total), n(lists7.week)),
    row("ltg-save-shares", "Lists shared", count(all, "saved_list_share", 0), count(week, "saved_list_share", 0)),
    ...names.filter((r) => !["", "(not set)"].includes(r.dimensionValues[0].value)).slice(0, 10)
      .map((r, i) => row("ltg-saved-" + i, r.dimensionValues[0].value, Number(r.metricValues[0].value), null, "Saved names")),
  ];
} catch (e) { console.error("Save button counts failed:", e.message); }

const rowsOut = [
  ...lists.map((r, i) => ({ id: 'ltg-list-' + i, site: 'ltg', group: 'Email lists', what: r.what, signedUp: r.confirmed, waiting: r.waiting, unsubscribed: r.unsubscribed, newWeek: r.newWeek, at })),
  ...planner.map((r, i) => ({ id: 'ltg-plan-' + i, site: 'ltg', group: 'Trip planner', what: r.what, signedUp: r.total, waiting: null, unsubscribed: null, newWeek: r.newWeek, at })),
  ...(theatre ? [
    { id: 'tg-readers', site: 'theatre', group: 'Reader accounts', what: 'Reader accounts', signedUp: theatre.confirmed, waiting: theatre.readers - theatre.confirmed, unsubscribed: null, newWeek: theatre.newWeek, at },
    { id: 'tg-newsletter', site: 'theatre', group: 'Email lists', what: 'Newsletter (ticked on their account)', signedUp: theatre.newsletter, waiting: null, unsubscribed: null, newWeek: null, at },
  ] : []),
  ...saves,
];
const data = rowsOut;
fs.writeFileSync(out, JSON.stringify(data, null, 2));
console.log(JSON.stringify(data, null, 2));
