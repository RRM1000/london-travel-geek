// Sign-up counts for the Geek Sites Traffic dashboard: London Travel Geek's email lists and trip planner
// (public.email_stats), and London Theatre Geek's reader accounts. Counts only, never an email address.
// Writes a flat array of rows, one per list, for the dashboard's "emails" dataset.
// Run from the london-travel-geek checkout (work/.env holds DATABASE_URL):
//   node ../ltg-review/scripts/db/email-stats-dashboard.mjs <out.json>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { connect } from "./lib.mjs";

const out = process.argv[2] || "dashboard-emails.json";
const n = (v) => (v == null ? null : Number(v));

const ltg = await connect();
const { rows } = await ltg.query("select what, confirmed, waiting_to_confirm, unsubscribed, new_last_7_days, sort from public.email_stats order by sort");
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

const at = new Date().toISOString();
const rowsOut = [
  ...lists.map((r, i) => ({ id: 'ltg-list-' + i, site: 'ltg', group: 'Email lists', what: r.what, signedUp: r.confirmed, waiting: r.waiting, unsubscribed: r.unsubscribed, newWeek: r.newWeek, at })),
  ...planner.map((r, i) => ({ id: 'ltg-plan-' + i, site: 'ltg', group: 'Trip planner', what: r.what, signedUp: r.total, waiting: null, unsubscribed: null, newWeek: r.newWeek, at })),
  ...(theatre ? [
    { id: 'tg-readers', site: 'theatre', group: 'Reader accounts', what: 'Reader accounts', signedUp: theatre.confirmed, waiting: theatre.readers - theatre.confirmed, unsubscribed: null, newWeek: theatre.newWeek, at },
    { id: 'tg-newsletter', site: 'theatre', group: 'Email lists', what: 'Newsletter (ticked on their account)', signedUp: theatre.newsletter, waiting: null, unsubscribed: null, newWeek: null, at },
  ] : []),
];
const data = rowsOut;
fs.writeFileSync(out, JSON.stringify(data, null, 2));
console.log(JSON.stringify(data, null, 2));
