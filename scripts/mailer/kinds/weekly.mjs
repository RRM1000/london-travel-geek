// Preview kinds weekend and on-sale (Agent W). Loaded by scripts/mailer/preview.mjs.
//
//   cd C:\Users\rober\Projects\london-travel-geek
//   node C:\Users\rober\Projects\ltg-review\scripts\mailer\preview.mjs --kind=weekend [--date=YYYY-MM-DD]
//   node C:\Users\rober\Projects\ltg-review\scripts\mailer\preview.mjs --kind=on-sale [--date=YYYY-MM-DD]
//
// --date is the day the draft would run on. Without it: the next Thursday (weekend) or Monday (on-sale), counting today.
// Read-only: the edition is built from the live events, deals and articles tables and the site's listings file, and
// written as files. Nothing is stored in newsletter_editions and nothing is sent. Per kind, into data/email-previews/<kind>/:
//   <weekOf>-editor        the review email Rob gets, with the "Approve and send" box
//   <weekOf>-reader        a reader with no interests set
//   <weekOf>-reader-<tag>  the same edition for a reader who ticked one interest, to show the section order
//   <weekOf>-edition.json  what newsletter_editions would hold
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const kinds = ["weekend", "on-sale", "deals", "new-guides"];

export async function run(kind, c) {
  const { REPO, args, query, write } = c;
  const mod = (p) => import(pathToFileURL(`${REPO}/supabase/functions/${p}`).href);
  const content = await mod("mailer/weekly-content.ts");
  const { renderEdition } = await mod("mailer/weekly-render.ts");
  const { p, esc } = await mod("_shared/mail/layout.ts");

  const real = content.londonToday();
  const nextDow = (dow) => content.addDays(real, (dow - new Date(`${real}T12:00:00Z`).getUTCDay() + 7) % 7);
  const monthly = kind === "deals" || kind === "new-guides";
  const date = typeof args.date === "string" ? args.date : monthly ? real : nextDow(kind === "weekend" ? 4 : 1);
  const fetchJson = async (u) => { const r = await fetch(u, { headers: { "user-agent": "londontravelgeek.co.uk mailer preview" } }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
  const monthlyMod = monthly ? await mod("mailer/monthly-content.ts") : null;
  let ed = kind === "weekend" ? await content.buildWeekend(query, date)
    : kind === "deals" ? await monthlyMod.buildDeals(query, date)
    : kind === "new-guides" ? await monthlyMod.buildGuides(query, date)
    : await content.buildOnSale(fetchJson, date);

  // The site's guide feed and photos, from the local preview, because the live site only has them after a push.
  const LOCAL = "http://localhost:4400";
  const feed = await fetchJson(`${LOCAL}/mail/guides.json`).then((j) => j.guides.map((g) => ({ ...g, image: g.image.replace("https://www.londontravelgeek.co.uk", LOCAL) }))).catch(() => { console.log("  no guide feed: start the preview on 4400"); return []; });
  ed = monthly && kind === "new-guides" ? content.addPhotos(ed, feed) : content.addGuides(ed, feed, date, await content.recentGuideUrls(query, kind, ed.weekOf));

  const unsub = "https://www.londontravelgeek.co.uk/newsletter/unsubscribe/?t=PREVIEW";
  const approve = `https://www.londontravelgeek.co.uk/newsletter/approve/?t=${"0".repeat(64)}`;
  write(kind, `${ed.weekOf}-editor`, renderEdition(ed, {
    unsubscribeUrl: "https://www.londontravelgeek.co.uk/newsletter/unsubscribe/",
    banner: {
      heading: "Draft for your review.",
      html: p(`This goes to N confirmed subscribers on the ${esc(kind)} list. Open the link to edit the intro, then approve it. Nothing is sent until you do. `) +
        p(`<a href="${esc(approve)}" style="display:inline-block;background:#d6392f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;">Approve and send</a>`),
      text: `Approve and send: ${approve}`,
    },
  }));
  write(kind, `${ed.weekOf}-reader`, renderEdition(ed, { unsubscribeUrl: unsub }));
  const last = ed.sections.filter((s) => s.interests.length).at(-1);
  if (last) write(kind, `${ed.weekOf}-reader-${last.interests[0]}`, renderEdition(ed, { interests: [last.interests[0]], unsubscribeUrl: unsub }));

  const dir = path.join(REPO, "data/email-previews", kind);
  fs.writeFileSync(path.join(dir, `${ed.weekOf}-edition.json`), JSON.stringify(ed, null, 2) + "\n");
  console.log(`${kind}: week of ${ed.weekOf}, drafted as on ${date}\n  subject: ${ed.subject}\n  intro:   ${ed.intro}`);
  for (const s of ed.sections) console.log(`  ${s.title || "(closing link)"}: ${s.items.length} item${s.items.length === 1 ? "" : "s"}`);
  console.log(`  written to ${dir}/${ed.weekOf}-*`);
}
