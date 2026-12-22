// Turns a stored edition into an email: HTML and text, sections in the reader's order, every link to our own
// site tagged with utm_campaign=<kind>. Built on the shared shell in _shared/mail/layout.ts.
import { SITE, button, callout, esc, guideCards, h2, isAffiliate, linker, p, shell, textShell, withUtm, type Mail } from "../_shared/mail/layout.ts";
import { C, SANS } from "../_shared/mail/brand.ts";
import { orderSections, type EditionSection } from "./weekly-content.ts";

export interface StoredEdition {
  kind: "weekend" | "on-sale" | "deals" | "new-guides";
  subject: string;
  intro: string;
  sections: EditionSection[];
}

const TITLE: Record<StoredEdition["kind"], string> = { weekend: "This weekend in London", "on-sale": "On sale this week", deals: "London deals", "new-guides": "New guides" };

export interface RenderOptions {
  interests?: string[];       // the reader's; their sections come first
  unsubscribeUrl: string;
  /** Editor preview only: an HTML box above the email, and the same words for the text part. */
  banner?: { heading: string; html: string; text: string };
}

/** The line an inbox shows after the subject: the intro without repeating the dates. */
const preheader = (ed: StoredEdition) => ed.intro.replace(/^[^:]{0,60}: /, "").replace(/^./, (c) => c.toUpperCase()).slice(0, 120);

/** One event or deal: title, dates, what it is, then where the links go. A hairline between rows. */
function eventRow(it: EditionSection["items"][number], i: number, link: ReturnType<typeof linker>): string {
  const links = [
    it.ticketUrl ? link(it.ticketUrl, it.ticketLabel && !/booking page/i.test(it.ticketLabel) ? `Tickets, ${it.ticketLabel}` : "Tickets", `color:${C.accentDeep};font-weight:600;`) : "",
    it.linkLabel ? link(it.url, it.linkLabel, `color:${C.accentDeep};font-weight:600;`) : "",
  ].filter(Boolean);
  return `<div style="padding:${i ? "16px" : "2px"} 0 16px;${i ? `border-top:1px solid ${C.line};` : ""}">`
    + `<p class="m-lg" style="margin:0 0 2px;font-size:18px;line-height:1.35;font-weight:700;">${link(it.url, it.title, `color:${C.ink};font-weight:700;text-decoration:none;`)}</p>`
    + (it.when ? `<p style="font-size:14px;color:${C.muted};margin:0 0 4px;">${esc(it.when)}</p>` : "")
    + (it.text ? `<p style="margin:0;">${esc(it.text)}</p>` : "")
    + (links.length ? `<p style="font-size:15px;margin:6px 0 0;">${links.join('<span style="color:#9aa5b1;"> &nbsp;|&nbsp; </span>')}</p>` : "")
    + "</div>";
}

export function renderEdition(ed: StoredEdition, o: RenderOptions): Mail {
  const link = linker(ed.kind);
  const sections = orderSections(ed.sections, o.interests ?? []);
  const h: string[] = [];
  const t: string[] = [];
  if (o.banner) { h.push(callout(o.banner.heading, o.banner.html, "blue")); t.push(o.banner.heading, o.banner.text, "", "-----", ""); }

  h.push(p(esc(ed.intro), "font-size:17px;"));
  t.push(ed.intro, "");
  for (const s of sections) {
    if (s.title) { h.push(h2(s.title)); t.push(s.title.toUpperCase()); }
    const guides = s.key === "guides" || ed.kind === "new-guides";
    if (guides) h.push(guideCards(s.items, ed.kind));
    s.items.forEach((it, i) => {
      if (!guides) h.push(eventRow(it, i, link));
      t.push(`${it.title}${it.when ? ` (${it.when})` : ""}`);
      if (it.text) t.push(`  ${it.text}`);
      t.push(`  ${it.linkLabel ? `${it.linkLabel}: ` : ""}${withUtm(it.url, ed.kind)}`);
      if (it.ticketUrl) t.push(`  Tickets${it.ticketLabel ? `, ${it.ticketLabel}` : ""}: ${withUtm(it.ticketUrl, ed.kind)}`);
    });
    if (s.more) {
      // The closing section has no title or items: its link is the email's main button.
      h.push(s.title ? p(link(s.more.url, s.more.text, `color:${C.accentDeep};font-weight:600;`), "margin-top:14px;") : `<div style="padding-top:14px;">${button(s.more.url, s.more.text, ed.kind)}</div>`);
      t.push(`${s.more.text}: ${withUtm(s.more.url, ed.kind)}`);
    }
    t.push("");
  }
  // Two things for the reader who isn't using this edition: the planner, and passing it on.
  h.push(callout("Planning a trip to London?", p(`Tell us your dates and interests and we email you a free day-by-day itinerary. ${link(`${SITE}/plan-my-trip/`, "Plan my trip")}`), "blue"));
  h.push(`<p style="${SANS}font-size:14px;color:${C.muted};margin:0;">Forwarded this by a friend? ${link(`${SITE}/newsletter/`, "Get your own copy", `color:${C.accentDeep};font-weight:600;`)}.</p>`);
  t.push(`Planning a trip to London? Get a free day-by-day itinerary: ${withUtm(`${SITE}/plan-my-trip/`, ed.kind)}`, `Forwarded this by a friend? Get your own copy: ${withUtm(`${SITE}/newsletter/`, ed.kind)}`);
  const affiliate = sections.some((s) => s.items.some((i) => isAffiliate(i.url) || (i.ticketUrl && isAffiliate(i.ticketUrl))));
  const html = shell({ title: TITLE[ed.kind], preheader: preheader(ed), body: h.join("\n"), unsubscribeUrl: o.unsubscribeUrl, affiliate });
  const text = textShell({ title: TITLE[ed.kind], lines: t, unsubscribeUrl: o.unsubscribeUrl, affiliate });
  return { subject: ed.subject, html, text, preheader: preheader(ed) };
}
