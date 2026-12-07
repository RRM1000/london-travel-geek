// The London Travel Geek look for every email: colours from the site's London theme
// (src/styles/global.css), a navy masthead with the roundel-red rule, a warm paper
// background and a navy footer. Email clients ignore stylesheets, so everything is
// inline and laid out with tables. No Deno or Node imports, so Node can load it too.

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

/** A red pill button that survives Outlook (table cell, not a styled link alone). */
export function button(url: string, label: string, rel = ' rel="noopener"'): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;"><tr>`
    + `<td style="background:${C.accent};border-radius:999px;">`
    + `<a href="${esc(url)}"${rel} style="display:inline-block;padding:12px 22px;${SANS}font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(label)}</a>`
    + `</td></tr></table>`;
}

/** Section heading with a short red rule above it, as on the site. */
export function heading(text: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:30px 0 0;"><tr><td style="width:36px;height:3px;background:${C.accent};font-size:0;line-height:0;">&nbsp;</td></tr></table>`
    + `<h2 class="m-h2" style="${SERIF}font-size:22px;line-height:1.25;font-weight:700;color:${C.ink};margin:10px 0 12px;">${esc(text)}</h2>`;
}

/** Small uppercase label in red, used for eyebrows and time-of-day labels. */
export const eyebrow = (text: string, extra = "") =>
  `<p style="${SANS}font-size:12px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:${C.accent};margin:0 0 6px;${extra}">${esc(text)}</p>`;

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

/** The whole document: masthead, white card, navy footer. */
export function frame(o: Frame): string {
  const u = (path: string) => o.campaign ? `${SITE}${path}?utm_source=newsletter&amp;utm_medium=email&amp;utm_campaign=${encodeURIComponent(o.campaign)}` : `${SITE}${path}`;
  const pre = o.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${C.bg};">${esc(o.preheader)}</div>`
    : "";
  const foot = `${SANS}font-size:12px;line-height:1.6;color:${C.chromeMuted};margin:0 0 8px;`;
  return [
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(o.title)}</title><style>@media only screen and (max-width:620px){.m-wrap{padding:12px 6px 0 !important}.m-body{padding:20px 16px 18px !important;font-size:14.5px !important;line-height:1.5 !important}.m-h1{font-size:23px !important}.m-h2{font-size:19px !important}.m-xl{font-size:17px !important}.m-lg{font-size:15px !important}}</style></head>`,
    `<body style="margin:0;padding:0;background:${C.bg};">${pre}`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:0 0 24px;">`,
    // masthead
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.chrome};border-bottom:3px solid ${C.accent};"><tr><td align="center" style="padding:16px 12px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;"><tr>`,
    `<td style="width:40px;padding-right:10px;"><a href="${u("/")}"><img src="${LOGO}" width="34" height="34" alt="" style="display:block;border:0;"></a></td>`,
    `<td style="${SANS}font-size:17px;font-weight:800;letter-spacing:.04em;color:#ffffff;"><a href="${u("/")}" style="color:#ffffff;text-decoration:none;">LONDON <span style="color:${C.accent};">TRAVEL</span> GEEK</a></td>`,
    `</tr></table></td></tr></table>`,
    // card
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;"><tr><td class="m-wrap" style="padding:20px 10px 0;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.surface};border:1px solid ${C.line};border-radius:14px;"><tr><td class="m-body" style="padding:28px 24px 24px;${SERIF}font-size:16px;line-height:1.6;color:${C.inkSoft};">`,
    o.eyebrow ? eyebrow(o.eyebrow) : "",
    `<h1 class="m-h1" style="${SERIF}font-size:30px;line-height:1.15;font-weight:700;color:${C.ink};margin:0 0 14px;">${esc(o.title)}</h1>`,
    o.body,
    `</td></tr></table></td></tr></table>`,
    // footer
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:960px;"><tr><td style="padding:20px 10px 0;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.chrome};border-radius:14px;"><tr><td style="padding:22px 24px;">`,
    `<p style="${SANS}font-size:14px;font-weight:800;letter-spacing:.04em;color:#ffffff;margin:0 0 6px;">LONDON <span style="color:${C.accent};">TRAVEL</span> GEEK</p>`,
    `<p style="${foot}">Independent London guides. <a href="${u("/plan-my-trip/")}" style="color:${C.chromeText};">Plan a trip</a> · <a href="${u("/whats-on/")}" style="color:${C.chromeText};">What's on</a> · <a href="${u("/guides/")}" style="color:${C.chromeText};">All guides</a></p>`,
    o.footerNote ? `<p style="${foot}">${o.footerNote}</p>` : "",
    o.unsubscribeUrl
      ? `<p style="${foot}margin:0;">You are getting this because you asked for it on londontravelgeek.co.uk. <a href="${esc(o.unsubscribeUrl)}" style="color:${C.chromeText};">${esc(o.unsubscribeLabel ?? "Unsubscribe")}</a></p>`
      : "",
    `</td></tr></table></td></tr></table>`,
    `</td></tr></table></body></html>`,
  ].join("\n");
}
