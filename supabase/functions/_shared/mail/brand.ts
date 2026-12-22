// The London Travel Geek look for every email, matching the site: a white masthead with the logo, a white
// panel on the warm page colour, hairlines, square-ish red buttons. Email clients ignore stylesheets, so
// everything is inline and laid out with tables. No Deno or Node imports, so Node can load it too.

export const C = {
  bg: "#faf7f2",        // --bg
  surface: "#ffffff",
  paper: "#f0ebe2",     // --surface-strong
  ink: "#0e1b2c",       // --ink
  inkSoft: "#22344a",
  muted: "#5a6a7d",
  accent: "#d6392f",    // roundel red
  accentDeep: "#b02c24",
  link: "#1d4e89",      // --secondary
  highlight: "#f2a93b",
  line: "#e2dbcf",
  lineStrong: "#cfc6b6",
  chrome: "#0e1b2c",
  chromeText: "#eef2f7",
  chromeMuted: "#9fb0c4",
};

export const SANS = `font-family:'Hanken Grotesk','Segoe UI',Roboto,Helvetica,Arial,sans-serif;`;
export const SERIF = `font-family:Georgia,'Times New Roman',serif;`;

const SITE = "https://www.londontravelgeek.co.uk";
const LOGO = `${SITE}/logo.png`;

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A red button that survives Outlook (table cell, not a styled link alone). */
export function button(url: string, label: string, rel = ' rel="noopener"'): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 24px;"><tr>`
    + `<td style="background:${C.accent};border-radius:8px;">`
    + `<a href="${esc(url)}"${rel} style="display:inline-block;padding:13px 24px;${SANS}font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(label)}</a>`
    + `</td></tr></table>`;
}

/** Section heading, with room above it. */
export function heading(text: string): string {
  return `<h2 class="m-h2" style="${SERIF}font-size:24px;line-height:1.25;font-weight:700;color:${C.ink};margin:38px 0 12px;">${esc(text)}</h2>`;
}

/** Small muted label above a title, and for time-of-day labels. */
export const eyebrow = (text: string, extra = "") =>
  `<p style="${SANS}font-size:14px;color:${C.muted};margin:0 0 4px;${extra}">${esc(text)}</p>`;

export interface Frame {
  title: string;
  eyebrow?: string;
  preheader?: string;
  body: string;
  footerNote?: string;   // already-escaped HTML, e.g. the affiliate disclosure
  unsubscribeUrl?: string;
  unsubscribeLabel?: string;
  campaign?: string;      // adds the newsletter utm tags to the masthead and footer links
}

/** The whole document: white masthead, white panel, plain footer on the page colour. */
export function frame(o: Frame): string {
  const u = (path: string) => o.campaign ? `${SITE}${path}?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=${encodeURIComponent(o.campaign)}` : `${SITE}${path}`;
  const pre = o.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.bg};">${esc(o.preheader)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>`
    : "";
  const foot = `${SANS}font-size:14px;line-height:1.6;color:${C.muted};margin:0 0 10px;`;
  const nav = (path: string, label: string) => `<a href="${u(path)}" style="color:${C.ink};">${label}</a>`;
  return [
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(o.title)}</title><style>@media only screen and (max-width:620px){.m-wrap{padding:12px 8px 0 !important}.m-body{padding:22px 18px 20px !important;font-size:16px !important}.m-h1{font-size:26px !important}.m-h2{font-size:21px !important;margin-top:30px !important}.m-xl{font-size:19px !important}.m-lg{font-size:17px !important}.m-col{display:block !important;width:100% !important;padding:0 !important}.m-img{width:100% !important}.m-text{padding-top:10px !important}}</style></head>`,
    `<body style="margin:0;padding:0;background:${C.bg};">${pre}`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:0 0 28px;">`,
    // masthead
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};border-bottom:1px solid ${C.lineStrong};"><tr><td align="center" style="padding:14px 18px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:940px;"><tr>`,
    `<td style="width:38px;padding-right:10px;"><a href="${u("/")}"><img src="${LOGO}" width="32" height="32" alt="" style="display:block;border:0;"></a></td>`,
    `<td style="${SANS}font-size:17px;font-weight:800;color:${C.ink};"><a href="${u("/")}" style="color:${C.ink};text-decoration:none;">LONDON <span style="color:${C.accent};">TRAVEL</span> GEEK</a></td>`,
    `</tr></table></td></tr></table>`,
    // panel
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;"><tr><td class="m-wrap" style="padding:22px 10px 0;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};border:1px solid ${C.lineStrong};border-radius:10px;"><tr><td class="m-body" style="padding:32px 36px 30px;${SANS}font-size:16px;line-height:1.6;color:${C.inkSoft};">`,
    o.eyebrow ? eyebrow(o.eyebrow) : "",
    `<h1 class="m-h1" style="${SERIF}font-size:34px;line-height:1.15;font-weight:700;color:${C.ink};margin:0 0 12px;">${esc(o.title)}</h1>`,
    o.body,
    `</td></tr></table></td></tr></table>`,
    // footer
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;"><tr><td style="padding:22px 24px 0;">`,
    `<p style="${foot}">${nav("/whats-on/", "What's on")} &nbsp; ${nav("/articles/london-deals/", "Deals")} &nbsp; ${nav("/plan-my-trip/", "Plan a trip")} &nbsp; ${nav("/guides/", "All guides")}</p>`,
    o.footerNote ? `<p style="${foot}">${o.footerNote}</p>` : "",
    o.unsubscribeUrl
      ? `<p style="${foot}margin:0;">You are getting this because you asked for it on londontravelgeek.co.uk. <a href="${esc(o.unsubscribeUrl)}" style="color:${C.ink};">${esc(o.unsubscribeLabel ?? "Unsubscribe")}</a></p>`
      : "",
    `</td></tr></table>`,
    `</td></tr></table></body></html>`,
  ].join("\n");
}
