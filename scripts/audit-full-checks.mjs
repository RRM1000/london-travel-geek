// Lists the ranked guides (pages with "Cited by" lines) by when their venues
// were last fully checked, most overdue first.
//
// A full check means every venue on the page checked against its own site:
// still open, hours, prices, booking rules, branches. The date lives in the
// guide's frontmatter as `lastFullCheck`; updatedAt can't stand in for it,
// because it moves on any edit (the breakfast guide's 22 Nov 2026 update was
// a source pass that rechecked two venues).
//
// Due every `fullCheckMonths` (default 6). Main food guides carry 3, hotels and other slow-changing guides 12.
// A guide with no lastFullCheck has never had one recorded and sorts first.
//
//   node scripts/audit-full-checks.mjs          # every ranked guide
//   node scripts/audit-full-checks.mjs --due    # only overdue ones
import fs from "node:fs";

const DIR = "src/content/articles";
const today = new Date();
const onlyDue = process.argv.includes("--due");

const rows = [];
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".md"))) {
  const s = fs.readFileSync(`${DIR}/${f}`, "utf8");
  if (!/Cited by \d/.test(s)) continue;
  if (/^draft:\s*true/m.test(s)) continue;
  const fm = s.split(/\r?\n---\r?\n/)[0];
  const last = (fm.match(/^lastFullCheck:\s*["']?(\d{4}-\d{2}-\d{2})/m) ?? [])[1] ?? null;
  const months = Number((fm.match(/^fullCheckMonths:\s*(\d+)/m) ?? [])[1] ?? 6);
  let due = null;
  if (last) {
    due = new Date(last);
    due.setMonth(due.getMonth() + months);
  }
  const overdue = !due || due <= today;
  if (onlyDue && !overdue) continue;
  rows.push({ slug: f.replace(/\.md$/, ""), last, months, due: due?.toISOString().slice(0, 10) ?? "now", overdue });
}

rows.sort((a, b) => (a.last ? 1 : 0) - (b.last ? 1 : 0) || String(a.due).localeCompare(String(b.due)));
console.log("guide | last full check | every | due");
for (const r of rows) console.log(`${r.slug} | ${r.last ?? "never recorded"} | ${r.months} months | ${r.due}${r.overdue ? " OVERDUE" : ""}`);
console.log(`\n${rows.filter((r) => r.overdue).length} of ${rows.length} overdue`);
