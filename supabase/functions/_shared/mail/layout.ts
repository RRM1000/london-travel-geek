// The HTML shell and small building blocks shared by every mailer email. Styling matches
// _shared/itinerary/render.ts (inline styles, table layout, 600px column). No Deno or Node imports, so the
// preview runner can load it under Node.
//
// Usage:
//   const link = linker("countdown-30");          // adds the utm tags to our own links, rel to affiliate links
//   const body = [h2("Book now"), ul([`${link(url, "Tower of London")}: timed ticket`])].join("\n");
//   const html = shell({ title, preheader, body, unsubscribeUrl, affiliate: true });
//   const text = textShell({ lines, unsubscribeUrl, affiliate: true });
//
// Every link to londontravelgeek.co.uk carries utm_source=newsletter&utm_medium=email&utm_campaign=<kind>, where kind
// is itinerary, countdown-30, countdown-7, countdown-1, weekend or on-sale.

const env = (k: string): string | undefined => {
  const g = globalThis as any;
  return g.Deno?.env?.get?.(k) ?? g.process?.env?.[k];
};

export const SITE = (env("SITE_URL") ?? "https://www.londontravelgeek.co.uk").replace(/\/$/, "");

export const DISCLOSURE =
  "Some links are affiliate links: if you book through them we may earn a commission, at no cost to you. Prices and opening times can change, so confirm them on the operator's site before you book.";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

import { C, SANS, button as brandButton, frame, heading } from "./brand.ts";

export const isAffiliate = (url: string) => /anrdoezrs\.net|getyourguide\.com|awin1\.com|tkqlhce\.com/.test(url);
const isOwn = (url: string) => {
  try { const h = new URL(url).hostname; return h === "londontravelgeek.co.uk" || h.endsWith(".londontravelgeek.co.uk"); } catch { return false; }
};

/** Adds the newsletter utm tags to a link to our own site. Any other link is returned unchanged. */
export function withUtm(url: string, campaign: string): string {
  if (!isOwn(url)) return url;
  const u = new URL(url);
  u.searchParams.set("utm_source", "newsletter");
  u.searchParams.set("utm_medium", "email");
  u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

/** Where a link lands, for link text. */
export function landing(url: string): string {
  if (/anrdoezrs\.net|hotels\.com/.test(url)) return "Hotels.com";
  if (/getyourguide\.com/.test(url)) return "GetYourGuide";
  return "Venue's site";
}

/** The final URL a reader gets: utm on our own pages, nothing added elsewhere. */
export const finalUrl = (url: string, campaign: string) => withUtm(url, campaign);

/** A link builder for one email kind. Returns the <a> HTML. */
export function linker(campaign: string) {
  return (url: string, label: string, style = `color:${C.accentDeep};font-weight:600;`) => {
    const rel = isAffiliate(url) ? ' rel="sponsored nofollow noopener"' : ' rel="noopener"';
    return `<a href="${esc(withUtm(url, campaign))}"${rel} style="${style}">${esc(label)}</a>`;
  };
}

export const h2 = (text: string) => heading(text);
export const h3 = (text: string) =>
  `<p style="${SANS}font-size:16px;font-weight:700;color:${C.ink};margin:18px 0 6px;">${esc(text)}</p>`;
/** A paragraph; html is already escaped by the caller. */
export const p = (html: string, extra = "") => `<p style="margin:0 0 12px;${extra}">${html}</p>`;
export const small = (html: string) => `<p style="${SANS}font-size:14px;color:${C.muted};margin:0 0 10px;">${html}</p>`;
/** A bullet list; each item is already-escaped HTML. */
export const ul = (items: string[]) =>
  items.length ? `<ul style="margin:0 0 16px;padding-left:20px;">${items.map((i) => `<li style="margin:0 0 10px;">${i}</li>`).join("")}</ul>` : "";
/** A bordered box with a bold heading that ends in a full stop and a body. tone: "amber" | "blue" | "red". */
export function callout(heading: string, innerHtml: string, tone: "amber" | "blue" | "red" = "amber") {
  const c = { amber: ["#fffaf0", "#ecd9ae"], blue: [C.bg, C.lineStrong], red: ["#fdf4f2", "#ecc4bf"] }[tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 24px;"><tr><td style="background:${c[0]};border:1px solid ${c[1]};border-radius:10px;padding:16px 18px 6px;"><p style="${SANS}font-size:16px;font-weight:700;color:${C.ink};margin:0 0 8px;">${esc(heading)}</p>${innerHtml}</td></tr></table>`;
}

/** Guides with a photo beside the text; on a phone the photo goes on top. Each card links to our own page. */
export function guideCards(items: { title: string; text: string; url: string; image?: string; alt?: string; cta?: string }[], campaign: string): string {
  return items.map((g) => {
    const href = esc(withUtm(g.url, campaign));
    const photo = g.image
      ? `<td class="m-col" width="240" valign="top" style="width:240px;padding:0 20px 0 0;"><a href="${href}"><img class="m-img" src="${esc(g.image)}" width="240" alt="${esc(g.alt ?? "")}" style="display:block;width:240px;height:auto;border:0;border-radius:8px;"></a></td>`
      : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;"><tr>${photo}`
      + `<td class="m-col m-text" valign="top"><p class="m-lg" style="${SANS}margin:0 0 4px;font-size:18px;line-height:1.35;font-weight:700;"><a href="${href}" style="color:${C.ink};text-decoration:none;">${esc(g.title)}</a></p>`
      + (g.text ? `<p style="margin:0 0 6px;">${esc(g.text)}</p>` : "")
      + `<p style="margin:0;"><a href="${href}" style="color:${C.accentDeep};font-weight:600;">${esc(g.cta ?? "Read the guide")}</a></p></td></tr></table>`;
  }).join("\n");
}

/** The main call to action: a red button. */
export const button = (url: string, label: string, campaign?: string) =>
  brandButton(campaign ? withUtm(url, campaign) : url, label, isAffiliate(url) ? ' rel="sponsored nofollow noopener"' : ' rel="noopener"');

export interface ShellOptions {
  title: string;
  preheader?: string;
  body: string;                 // inner HTML, built from the helpers above
  unsubscribeUrl: string;
  affiliate?: boolean;          // print the affiliate disclosure
  eyebrow?: string;             // small label above the title
}

/** The full HTML document. */
export function shell(o: ShellOptions): string {
  return frame({
    title: o.title,
    eyebrow: o.eyebrow,
    preheader: o.preheader,
    body: o.body,
    footerNote: o.affiliate ? esc(DISCLOSURE) : undefined,
    unsubscribeUrl: o.unsubscribeUrl,
    campaign: o.body.match(/utm_campaign=([a-z0-9-]+)/)?.[1],
  });
}

/** The plain-text twin: lines are joined, then the footer is added. */
export function textShell(o: { title: string; lines: string[]; unsubscribeUrl: string; affiliate?: boolean }): string {
  const out = [o.title, "", ...o.lines];
  if (o.affiliate) out.push("", DISCLOSURE);
  out.push("", `You are getting this because you asked for it on londontravelgeek.co.uk. Unsubscribe: ${o.unsubscribeUrl}`, "", "London Travel Geek, www.londontravelgeek.co.uk");
  return out.join("\n");
}

/** Plain-text URL with utm, for the text part. */
export const textUrl = (url: string, campaign: string) => withUtm(url, campaign);

export interface Mail { subject: string; html: string; text: string; preheader?: string }
