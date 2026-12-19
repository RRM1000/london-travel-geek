// Checks that every number printed in the pubs-with-rooms guide is still true.
//
// Figures are READ OUT OF THE ARTICLE and compared against data/evidence.json,
// the same design as verify-family-hotels-citations.mjs: the evidence block,
// each entry's "Cited by N" line, and that each entry sits in the section its
// citation count puts it in.
//
//   node scripts/verify-pubs-with-rooms-citations.mjs
import fs from "node:fs";

const TOPIC = "pubs-with-rooms";
const ARTICLE = process.env.ARTICLE ?? "src/content/articles/pubs-with-rooms-london.md";
const article = fs.readFileSync(ARTICLE, "utf8").replace(/\r\n/g, "\n");
const body = article.replace(/^---\n[\s\S]*?\n---\n/, "");
const evidence = JSON.parse(fs.readFileSync("data/evidence.json", "utf8"));

const norm = (s) =>
  String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ").replace(/^(the|a)\s+/, "").replace(/[^a-z0-9]+/g, "");

const errors = [];
const check = (label, claimed, actual) => {
  if (String(claimed) !== String(actual)) errors.push(`${label}: article says ${claimed}, data says ${actual}`);
};

const rows = Object.values(evidence)
  .filter((v) => (v.topics ?? []).includes(TOPIC))
  .map((v) => ({ name: v.name, count: v.byTopic[TOPIC].sourceCount, cites: v.byTopic[TOPIC].citations ?? v.byTopic[TOPIC].sourceCount }));
const countOf = new Map(rows.map((r) => [norm(r.name), r.count]));

// ---- the evidence block ------------------------------------------------------
const named = body.match(/\*\*(\d+) named pubs\*\*/);
if (!named) errors.push('evidence block: "N named pubs" not found or reworded');
else check("named pubs", named[1], rows.length);
const two = body.match(/\*\*(\d+) pubs are named by two or more independent sources/);
if (!two) errors.push("evidence block: two-or-more sentence not found or reworded");
else check("named by 2+", two[1], rows.filter((r) => r.count >= 2).length);
const cit = body.match(/\*\*\d+ sources carrying (\d+) citations\*\*/);
if (!cit) errors.push("evidence block: citations figure not found");
else check("citations", cit[1], rows.reduce((a, r) => a + r.count, 0));

// ---- entries, by section -------------------------------------------------------
const BANDS = {
  "The most recommended": [4, 99],
  "Also strongly backed": [3, 3],
  "Named by two sources": [2, 2],
  "Named once, and worth a look": [1, 1],
  "New rooms": [1, 1],
};
let entries = 0;
for (const part of body.split(/^## /m).slice(1)) {
  const [head, ...rest] = part.split("\n");
  const band = BANDS[head.trim()];
  const text = rest.join("\n");
  for (const m of text.matchAll(/^### (.+)\n\n(\*[^\n]*\*)/gm)) {
    entries++;
    const name = m[1].trim();
    const cited = m[2].match(/Cited by (\d+) sources?/);
    if (!cited) { errors.push(`${name}: no "Cited by" in its facts line`); continue; }
    const key = norm(name);
    if (!countOf.has(key)) { errors.push(`${name}: no ${TOPIC} evidence under that name`); continue; }
    check(`${name} citation line`, cited[1], countOf.get(key));
    if (band && (countOf.get(key) < band[0] || countOf.get(key) > band[1]))
      errors.push(`${name}: in "${head.trim()}" but cited by ${countOf.get(key)}`);
  }
}
if (entries < 25) errors.push(`only ${entries} entries matched - has the format changed?`);

if (errors.length) {
  console.log(`verify-pubs-with-rooms-citations: ${errors.length} problem(s)`);
  for (const e of errors) console.log("  - " + e);
  process.exit(1);
}
console.log(`verify-pubs-with-rooms-citations: ${entries} entries and the evidence block match data/evidence.json`);
