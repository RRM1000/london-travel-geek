// Checks every "Cited by N sources", every British Pie Awards or Good Food Guide badge and the
// figures in the evidence callout of the pies article against
// data/evidence.json and data/consensus/pies.json.
//
// Counts are TOPIC-SCOPED: evidence.json's sourceCount spans every corpus, and
// a single guide must not print that. The source total is DISTINCT publications
// and channels, the same unit the per-venue counts use - Time Out's three
// records are one source.
import fs from "node:fs";

const TOPIC = "pies";
const art = fs.readFileSync("src/content/articles/best-pies-london.md", "utf8");
const ev = JSON.parse(fs.readFileSync("data/evidence.json", "utf8"));
const doc = JSON.parse(fs.readFileSync(`data/consensus/${TOPIC}.json`, "utf8"));

const norm = (s) =>
  String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ").replace(/^(the|a)\s+/, "").replace(/[^a-z0-9]+/g, "");

const ALIAS = JSON.parse(fs.readFileSync("data/name-aliases.json", "utf8")).aliases ?? {};
const resolve = (n) => norm(ALIAS[Object.keys(ALIAS).find((k) => norm(k) === norm(n))] ?? n);

// Same rule as build-evidence.mjs: YouTube and TikTok count per channel.
const hostOf = (url) => {
  const u = new URL(url);
  const host = u.hostname.replace(/^www\./, "");
  if (/^(youtube\.com|youtu\.be|tiktok\.com)$/.test(host)) {
    const handle = u.pathname.match(/\/(@[^/]+)/)?.[1];
    if (handle) return `${host}/${handle}`;
  }
  return host;
};

const evByNorm = {};
for (const v of Object.values(ev)) evByNorm[norm(v.name)] = v;
// A heading may carry a place after a comma ("The Castle, Islington" is the
// record's own name; "The Harwood Arms, Fulham" is not). Try the whole heading
// first, then the part before the comma.
const lookup = (h) => evByNorm[resolve(h)] ?? evByNorm[resolve(h.split(",")[0])];

const errors = [], checked = [];
let lastName = null;
for (const line of art.split(/\r?\n/)) {
  const h = line.match(/^#{3,4}\s+(.+?)\s*$/);
  if (h) lastName = h[1].replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  if (/^##\s/.test(line)) lastName = null;
  const b = line.match(/^\s*[-*]\s*\*\*\[([^\]]+)\]\([^)]*\)\*\*/) ?? line.match(/^\s*[-*]\s*\*\*([^*]+?)\*\*/);
  if (b) lastName = b[1].trim();

  const claimed = line.match(/Cited by (\d+) sources?/)?.[1];
  if (claimed && lastName) {
    const rec = lookup(lastName);
    if (!rec) errors.push(`${lastName}: not in evidence.json at all`);
    else {
      const scoped = rec.byTopic?.[TOPIC]?.sourceCount ?? null;
      if (scoped === null) errors.push(`${lastName}: has no ${TOPIC} citations at all`);
      else if (scoped !== Number(claimed)) errors.push(`${lastName}: article says ${claimed}, ${TOPIC} corpus says ${scoped}`);
      else checked.push(`${lastName}: ${claimed} OK`);
    }
  }

  // An award badge must correspond to a real tier-A citation in THIS corpus.
  if (/British Pie Awards|Good Food Guide pick/.test(line) && lastName && /Cited by/.test(line)) {
    const rec = lookup(lastName);
    if (!rec?.byTopic?.[TOPIC]?.hasAward) errors.push(`${lastName}: badged with an award but carries no tier-A ${TOPIC} citation`);
    else checked.push(`${lastName}: award OK`);
  }
}

const venues = Object.values(ev).filter((v) => v.byTopic?.[TOPIC]).map((v) => ({ ...v, ...v.byTopic[TOPIC] }));
const actual = {
  sources: new Set(doc.sources.map((s) => hostOf(s.url))).size,
  citations: doc.sources.reduce((n, s) => n + (s.names ?? []).length, 0),
  venues: venues.length,
  twoPlus: venues.filter((v) => v.sourceCount >= 2).length,
  awards: venues.filter((v) => v.hasAward).length,
};
const m = art.match(/\*\*(\d+) sources carrying (\d+) citations\*\* across \*\*(\d+) named places\*\*/);
const m2 = art.match(/\*\*(\d+) are named by two or more independent sources; (\d+) carry a British Pie Award or a Good Food Guide pick\.\*\*/);
if (!m || !m2) errors.push("methodology: could not find the figures block in the article");
else {
  const claimed = { sources: +m[1], citations: +m[2], venues: +m[3], twoPlus: +m2[1], awards: +m2[2] };
  for (const k of Object.keys(actual))
    if (claimed[k] !== actual[k])
      errors.push(`methodology: article says ${k} = ${claimed[k]}, evidence build says ${actual[k]}`);
}

console.log(`${checked.length} claim(s) verified against the evidence build`);
console.log(`actual figures: ${JSON.stringify(actual)}`);
console.log(`methodology figures: ${errors.some((e) => e.startsWith("methodology")) ? "MISMATCH" : "all correct"}`);
if (errors.length) {
  console.log(`\n${errors.length} PROBLEM(S):`);
  errors.forEach((e) => console.log("  " + e));
  process.exit(1);
}
console.log("\nno unverifiable numbers found");
