// Builds the emails that would go out, from live read-only data, and writes them to data/email-previews/<kind>/.
// It sends nothing and writes nothing to the database.
//
//   cd C:\Users\rober\Projects\london-travel-geek     (holds work/.env and pg)
//   node C:\Users\rober\Projects\ltg-review\scripts\mailer\preview.mjs --kind=countdown-30 [--date=YYYY-MM-DD] [--fixtures] [--only=<name part>]
//
// Every file in scripts/mailer/kinds/ registers kinds: it exports `kinds` (an array of names) and `run(kind, ctx)`.
// To add a kind, add a file there; do not edit this runner. ctx = { REPO, args, query(sql, params), today, write(kind, name, mail) }.
// --kind=all runs every registered kind.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO = "C:/Users/rober/Projects/ltg-review";
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));

const registry = new Map();
for (const f of fs.readdirSync(path.join(REPO, "scripts/mailer/kinds")).filter((x) => x.endsWith(".mjs")).sort()) {
  const mod = await import(pathToFileURL(path.join(REPO, "scripts/mailer/kinds", f)).href);
  for (const k of mod.kinds ?? []) registry.set(k, mod);
}
const wanted = args.kind === "all" ? [...registry.keys()] : args.kind ? [String(args.kind)] : [];
if (!wanted.length || wanted.some((k) => !registry.has(k))) {
  console.log(`Usage: preview.mjs --kind=<${[...registry.keys()].join("|")}|all> [--date=YYYY-MM-DD] [--fixtures] [--only=<name part>]`);
  process.exit(1);
}

const { connect } = await import(pathToFileURL(`${REPO}/scripts/db/lib.mjs`).href);
const { londonToday } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/mail/dates.ts`).href);
const today = typeof args.date === "string" ? args.date : londonToday();

const client = await connect();
const query = async (sql, params = []) => (await client.query(sql, params)).rows;
const write = (kind, name, mail) => {
  const dir = path.join(REPO, "data/email-previews", kind);
  fs.mkdirSync(dir, { recursive: true });
  const safe = String(name).replace(/[^a-z0-9._-]+/gi, "-");
  fs.writeFileSync(path.join(dir, `${safe}.html`), mail.html);
  fs.writeFileSync(path.join(dir, `${safe}.txt`), `Subject: ${mail.subject}\n\n${mail.text}\n`);
};

try {
  for (const kind of wanted) await registry.get(kind).run(kind, { REPO, args, query, today, write });
} finally {
  await client.end();
}
