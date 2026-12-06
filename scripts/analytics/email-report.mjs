// How the emails performed over the past seven days: Brevo's opens and clicks per email kind, and what those
// emails brought to the site (GA4 sessions and affiliate clicks for utm_medium=email, by campaign).
//
//   BREVO_API_KEY=... node scripts/analytics/email-report.mjs        pull, write data/analytics/email-<date>.json, print the table
//   node scripts/analytics/email-report.mjs --report                 print the latest file again, no API calls
//   node scripts/analytics/email-report.mjs --days=14                a different window (default 7)
//
// The Brevo key is read from the environment variable BREVO_API_KEY only; it is never read from a file. Without it
// this script says so and stops. The GA4 half uses the same service account and property as pull-analytics.mjs
// (GA4_PROPERTY_ID, default 548094096). If GA4 cannot be read, the Brevo half is still written.
//
// Every send carries a Brevo tag equal to its kind, and every link to the site carries utm_campaign=<kind>, so the
// two halves line up row by row. Kinds: itinerary, countdown-30, countdown-7, countdown-1, weekend, on-sale.
//
// Opens are inflated by mail clients that pre-load images (Apple Mail Privacy Protection), so read clicks and
// sessions first and opens as a trend.
import fs from "node:fs";
import path from "node:path";

const KINDS = ["itinerary", "countdown-30", "countdown-7", "countdown-1", "weekend", "on-sale"];
const OUT_DIR = "data/analytics";
const GA4_PROPERTY_ID = process.env.GA4_PROPERTY_ID ?? "548094096";
const args = process.argv.slice(2);
const days = Number((args.find((a) => a.startsWith("--days=")) ?? "").slice(7)) || 7;

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - n); return d; };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
// The last `days` complete days, ending yesterday.
const range = { start: iso(daysAgo(days)), end: iso(daysAgo(1)) };
const outFile = path.join(OUT_DIR, `email-${today}.json`);

function print(out) {
  const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "-");
  const cols = ["kind", "sent", "delivered", "opens", "open%", "clicks", "click%", "unsub", "bounced", "sessions", "aff.clicks"];
  const rows = out.kinds.map((k) => [
    k.kind, k.brevo?.requests ?? "-", k.brevo?.delivered ?? "-", k.brevo?.uniqueOpens ?? "-", pct(k.brevo?.uniqueOpens, k.brevo?.delivered),
    k.brevo?.uniqueClicks ?? "-", pct(k.brevo?.uniqueClicks, k.brevo?.delivered), k.brevo?.unsubscribed ?? "-",
    k.brevo ? (k.brevo.hardBounces ?? 0) + (k.brevo.softBounces ?? 0) : "-",
    k.ga4 ? k.ga4.sessions : "-", k.ga4 ? k.ga4.affiliateClicks : "-",
  ].map(String));
  const w = cols.map((c, i) => Math.max(c.length, ...rows.map((r) => r[i].length)));
  const line = (r) => r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join("  ");
  console.log(`\nEmail report  ${out.window.start} to ${out.window.end}\n`);
  console.log(line(cols));
  for (const r of rows) console.log(line(r));
  if (out.ga4Error) console.log(`\nGA4 columns are empty: ${out.ga4Error}`);
  console.log("\nOpens count unique readers and are inflated by image pre-loading; clicks and sessions are the better signal.");
  if (out.file) console.log(`Written to ${out.file}\n`);
}

async function brevoReport(key, tag) {
  const u = new URL("https://api.brevo.com/v3/smtp/statistics/aggregatedReport");
  u.searchParams.set("startDate", range.start);
  u.searchParams.set("endDate", range.end);
  u.searchParams.set("tag", tag);
  const r = await fetch(u, { headers: { "api-key": key, accept: "application/json" } });
  const text = await r.text();
  if (!r.ok) throw new Error(`Brevo ${tag}: ${r.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function ga4Report() {
  const { google } = await import("googleapis");
  const { KEY_PATH } = await import("../sheets.mjs");
  if (!fs.existsSync(KEY_PATH)) throw new Error(`service account not found at ${KEY_PATH}; set GOOGLE_SERVICE_ACCOUNT to its path`);
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(fs.readFileSync(KEY_PATH, "utf8")),
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
  });
  const data = google.analyticsdata({ version: "v1beta", auth });
  const run = async (body) => {
    const res = await data.properties.runReport({ property: `properties/${GA4_PROPERTY_ID}`, requestBody: body });
    return (res.data.rows ?? []).map((r) => ({ campaign: r.dimensionValues[0].value, n: Number(r.metricValues[0].value) }));
  };
  const email = { filter: { fieldName: "sessionMedium", stringFilter: { value: "email", matchType: "EXACT" } } };
  const dateRanges = [{ startDate: range.start, endDate: range.end }];
  const sessions = await run({ dateRanges, dimensions: [{ name: "sessionCampaignName" }], metrics: [{ name: "sessions" }], dimensionFilter: email, limit: 100 });
  // Affiliate clicks fired during a session that came from an email, by the email's campaign.
  const affiliate = await run({
    dateRanges, dimensions: [{ name: "sessionCampaignName" }], metrics: [{ name: "eventCount" }], limit: 100,
    dimensionFilter: { andGroup: { expressions: [email, { filter: { fieldName: "eventName", stringFilter: { value: "affiliate_click", matchType: "EXACT" } } }] } },
  });
  const by = (rows) => Object.fromEntries(rows.map((r) => [r.campaign, r.n]));
  return { sessions: by(sessions), affiliate: by(affiliate) };
}

async function main() {
  if (args.includes("--report")) {
    const files = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).filter((f) => /^email-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
    if (!files.length) throw new Error("No email report yet: run it without --report first.");
    return print(JSON.parse(fs.readFileSync(path.join(OUT_DIR, files.at(-1)), "utf8")));
  }

  const ga4Only = args.includes("--ga4-only"); // checks the GA4 half without a Brevo key
  const key = process.env.BREVO_API_KEY;
  if (!key && !ga4Only) {
    console.error("BREVO_API_KEY is not set, so there is nothing to report. Set it in the environment and run again.");
    process.exit(1);
  }

  const out = { pulledAt: new Date().toISOString(), window: { days, ...range }, file: outFile, kinds: KINDS.map((kind) => ({ kind })) };
  if (!ga4Only) for (const k of out.kinds) {
    try { k.brevo = await brevoReport(key, k.kind); } catch (e) { k.brevoError = String(e.message ?? e); }
  }
  if (!ga4Only && out.kinds.every((k) => k.brevoError)) throw new Error(out.kinds[0].brevoError);

  try {
    const ga = await ga4Report();
    for (const k of out.kinds) k.ga4 = { sessions: ga.sessions[k.kind] ?? 0, affiliateClicks: ga.affiliate[k.kind] ?? 0 };
    // Campaigns that arrived in GA4 under a name we did not send, such as a mistyped utm_campaign.
    out.ga4Other = Object.fromEntries(Object.entries(ga.sessions).filter(([c]) => !KINDS.includes(c)));
  } catch (e) {
    out.ga4Error = String(e.message ?? e).split("\n")[0].slice(0, 200);
  }

  if (ga4Only) return print(out);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
  print(out);
}

main().catch((e) => {
  console.error(`\n${e.message ?? e}`);
  process.exit(1);
});
