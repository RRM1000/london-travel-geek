// Turns a stored edition into an email: HTML and text, sections in the reader's order, every link to our own
// site tagged with utm_campaign=<kind>. Built on the shared shell in _shared/mail/layout.ts.
import { callout, esc, h2, isAffiliate, linker, p, shell, small, textShell, withUtm, type Mail } from "../_shared/mail/layout.ts";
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

export function renderEdition(ed: StoredEdition, o: RenderOptions): Mail {
  const link = linker(ed.kind);
  const sections = orderSections(ed.sections, o.interests ?? []);
  const h: string[] = [];
  const t: string[] = [];
  if (o.banner) { h.push(callout(o.banner.heading, o.banner.html, "blue")); t.push(o.banner.heading, o.banner.text, "", "-----", ""); }

  h.push(p(esc(ed.intro)));
  t.push(ed.intro, "");
  for (const s of sections) {
    if (s.title) { h.push(h2(s.title)); t.push(s.title.toUpperCase()); }
    for (const it of s.items) {
      h.push(`<p class="m-lg" style="margin:0 0 2px;font-size:17px;font-weight:700;">${link(it.url, it.title)}</p>`);
      if (it.when) h.push(`<p style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:13px;color:#6b7280;margin:0 0 2px;">${esc(it.when)}</p>`);
      if (it.text) h.push(p(esc(it.text), it.ticketUrl ? "margin-bottom:4px;" : ""));
      if (it.ticketUrl) h.push(p(`${link(it.ticketUrl, it.ticketLabel ? `Tickets: ${it.ticketLabel}` : "Tickets")}`, "font-size:14px;"));
      t.push(`${it.title}${it.when ? ` (${it.when})` : ""}`);
      if (it.text) t.push(`  ${it.text}`);
      t.push(`  ${withUtm(it.url, ed.kind)}`);
      if (it.ticketUrl) t.push(`  Tickets${it.ticketLabel ? `: ${it.ticketLabel}` : ""}: ${withUtm(it.ticketUrl, ed.kind)}`);
    }
    if (s.more) {
      h.push(small(link(s.more.url, s.more.text, "color:#4b5563;")));
      t.push(`${s.more.text} ${withUtm(s.more.url, ed.kind)}`);
    }
    t.push("");
  }
  const affiliate = sections.some((s) => s.items.some((i) => isAffiliate(i.url) || (i.ticketUrl && isAffiliate(i.ticketUrl))));
  const html = shell({ title: TITLE[ed.kind], preheader: ed.intro.slice(0, 120), body: h.join("\n"), unsubscribeUrl: o.unsubscribeUrl, affiliate });
  const text = textShell({ title: TITLE[ed.kind], lines: t, unsubscribeUrl: o.unsubscribeUrl, affiliate });
  return { subject: ed.subject, html, text, preheader: ed.intro.slice(0, 120) };
}
