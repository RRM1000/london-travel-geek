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

const SANS = "font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;";
const SERIF = "font-family:Georgia,'Times New Roman',serif;color:#1d2433;";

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
  return (url: string, label: string, style = "color:#0b5cab;") => {
    const rel = isAffiliate(url) ? ' rel="sponsored nofollow noopener"' : ' rel="noopener"';
    return `<a href="${esc(withUtm(url, campaign))}"${rel} style="${style}">${esc(label)}</a>`;
  };
}

export const h2 = (text: string) =>
  `<h2 style="${SANS}font-size:18px;margin:24px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px;">${esc(text)}</h2>`;
export const h3 = (text: string) =>
  `<p style="${SANS}font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;margin:14px 0 4px;">${esc(text)}</p>`;
/** A paragraph; html is already escaped by the caller. */
export const p = (html: string, extra = "") => `<p style="margin:0 0 12px;${extra}">${html}</p>`;
export const small = (html: string) => `<p style="${SANS}font-size:13px;color:#4b5563;margin:0 0 10px;">${html}</p>`;
/** A bullet list; each item is already-escaped HTML. */
export const ul = (items: string[]) =>
  items.length ? `<ul style="margin:0 0 16px;padding-left:18px;">${items.map((i) => `<li style="margin:0 0 8px;">${i}</li>`).join("")}</ul>` : "";
/** A tinted box with a bold heading that ends in a full stop and a body. tone: "amber" | "blue" | "red". */
export function callout(heading: string, innerHtml: string, tone: "amber" | "blue" | "red" = "amber") {
  const c = { amber: ["#fff7e0", "#e0a800"], blue: ["#eaf3fc", "#0b5cab"], red: ["#fdecea", "#c0392b"] }[tone];
  return `<div style="background:${c[0]};border-left:4px solid ${c[1]};padding:12px 14px;margin:0 0 20px;"><p style="${SANS}font-weight:700;margin:0 0 6px;">${esc(heading)}</p>${innerHtml}</div>`;
}

export interface ShellOptions {
  title: string;
  preheader?: string;
  body: string;                 // inner HTML, built from the helpers above
  unsubscribeUrl: string;
  affiliate?: boolean;          // print the affiliate disclosure
}

/** The full HTML document. */
export function shell(o: ShellOptions): string {
  const pre = o.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f4f1ea;">${esc(o.preheader)}</div>`
    : "";
  return [
    `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>`,
    `<body style="margin:0;padding:0;background:#f4f1ea;">${pre}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;"><tr><td align="center" style="padding:16px 8px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:6px;"><tr><td style="padding:24px 20px;${SERIF}font-size:16px;line-height:1.5;">`,
    `<p style="${SANS}font-size:12px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 8px;color:#6b7280;">London Travel Geek</p>`,
    `<h1 style="font-size:26px;line-height:1.2;margin:0 0 12px;">${esc(o.title)}</h1>`,
    o.body,
    o.affiliate ? `<p style="${SANS}font-size:12px;color:#6b7280;margin:24px 0 0;">${esc(DISCLOSURE)}</p>` : "",
    `<p style="${SANS}font-size:12px;color:#6b7280;margin:${o.affiliate ? 8 : 24}px 0 0;">You are getting this because you asked for it on londontravelgeek.co.uk. <a href="${esc(o.unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe</a></p>`,
    `</td></tr></table></td></tr></table></body></html>`,
  ].join("\n");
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
