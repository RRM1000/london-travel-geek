// Copies the planner's data out of the database into tmp/planner-data.json (never committed), for the preview's
// own trip planner (scripts/lib/planner-dev.mjs). Read-only. Run from the main checkout, for work/.env and pg:
//   node ../ltg-review/scripts/planner/snapshot.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { connect } = await import(pathToFileURL(`${REPO}/scripts/db/lib.mjs`).href);
const { loadPlannerData } = await import(pathToFileURL(`${REPO}/supabase/functions/_shared/itinerary/data.ts`).href);
const db = await connect();
const data = await loadPlannerData(async (sql, params) => (await db.query(sql, params)).rows);
await db.end();
fs.mkdirSync(`${REPO}/tmp`, { recursive: true });
fs.writeFileSync(`${REPO}/tmp/planner-data.json`, JSON.stringify(data));
console.log(Object.entries(data).map(([k, v]) => `${k} ${v.length}`).join(", "));
