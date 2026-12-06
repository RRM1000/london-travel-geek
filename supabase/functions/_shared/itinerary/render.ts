// Turns a Plan into the itinerary email: subject, HTML (inline styles, table layout) and plain text.
import type { Plan, Slot } from "./types.ts";

const LABEL: Record<Slot["slot"], string> = {
  morning: "Morning", afternoon: "Afternoon", evening: "Evening", lunch: "Lunch", dinner: "Dinner",
};

const esc = (s: string) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Where a link lands, so the link text says so. */
function landing(url: string): string {
  if (/anrdoezrs\.net|hotels\.com/.test(url)) return "Hotels.com";
  if (/getyourguide\.com/.test(url)) return "GetYourGuide";
  return "the hotel's own site";
}
const isAffiliate = (url: string) => /anrdoezrs\.net|getyourguide\.com/.test(url);
const rel = (url: string) => (isAffiliate(url) ? ' rel="sponsored nofollow noopener"' : ' rel="noopener"');

/** The second afternoon item on a packed day reads as late afternoon. */
function labelsFor(d: Plan["days"][number]): string[] {
  let aft = 0;
  return d.slots.map((s) => (s.slot === "afternoon" && aft++ > 0 ? "Late afternoon" : LABEL[s.slot]));
}

function dayHeading(d: Plan["days"][number]): string {
  const when = d.date ? `${d.weekday}, ${dayMonthYear(d.date)}` : "";
  const areas = d.areas.length > 1 ? `${d.areas.slice(0, -1).join(", ")} and ${d.areas[d.areas.length - 1]}` : (d.areas[0] ?? "");
  return [`Day ${d.n}`, when, areas].filter(Boolean).join(" - ");
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function dayMonthYear(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function renderEmail(plan: Plan, links: { tripUrl: string; unsubscribeUrl?: string }): { subject: string; html: string; text: string } {
  const subject = `Your London itinerary: ${plan.title.replace(/ in London/, "").replace(/^(\w)/, (c) => c.toLowerCase())}`.slice(0, 120);
  const disclosure = "Some links are affiliate links: if you book through them we may earn a commission, at no cost to you. Prices and opening times can change, so confirm them on the operator's site before you book.";

  // ---------- text
  const t: string[] = [];
  t.push(plan.title, "", plan.intro, "");
  t.push(`Open this plan on your phone: ${links.tripUrl}`, "");
  if (plan.bookNow.length) {
    t.push("BOOK NOW");
    for (const b of plan.bookNow) t.push(`- ${b.title}: ${b.why} ${b.url}`);
    t.push("");
  }
  for (const d of plan.days) {
    t.push(dayHeading(d).toUpperCase());
    const lab = labelsFor(d);
    for (const [k, s] of d.slots.entries()) {
      t.push(`${lab[k]}: ${s.title} (${s.area})`);
      t.push(`  ${s.text}`);
      t.push(`  ${s.url}`);
      if (s.tour) t.push(`  Tour option on GetYourGuide: ${s.tour.title} ${s.tour.url}`);
    }
    if (d.rainSwap) t.push(`If it rains: ${d.rainSwap.title} ${d.rainSwap.text} ${d.rainSwap.url}`);
    t.push("");
  }
  if (plan.tips?.length) {
    t.push("GOOD TO KNOW");
    for (const x of plan.tips) t.push(`- ${x.title}. ${x.text} ${x.url}`);
    t.push("");
  }
  if (plan.hotels.length) {
    t.push("WHERE TO STAY");
    for (const h of plan.hotels) t.push(`- ${h.name}, ${h.area}: ${h.priceNote}. ${h.url} (${landing(h.url)})`);
    t.push("");
  }
  t.push(disclosure);
  if (links.unsubscribeUrl) t.push("", `Unsubscribe: ${links.unsubscribeUrl}`);
  t.push("", "London Travel Geek, www.londontravelgeek.co.uk");

  // ---------- html
  const font = "font-family:Georgia,'Times New Roman',serif;color:#1d2433;";
  const sans = "font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;";
  const a = (url: string, label: string) => `<a href="${esc(url)}"${rel(url)} style="color:#0b5cab;">${esc(label)}</a>`;
  const h: string[] = [];
  h.push(`<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(plan.title)}</title></head>`);
  h.push(`<body style="margin:0;padding:0;background:#f4f1ea;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;"><tr><td align="center" style="padding:16px 8px;">`);
  h.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:6px;"><tr><td style="padding:24px 20px;${font}font-size:16px;line-height:1.5;">`);
  h.push(`<p style="${sans}font-size:12px;letter-spacing:.08em;text-transform:uppercase;margin:0 0 8px;color:#6b7280;">London Travel Geek</p>`);
  h.push(`<h1 style="font-size:26px;line-height:1.2;margin:0 0 12px;">${esc(plan.title)}</h1>`);
  h.push(`<p style="margin:0 0 16px;">${esc(plan.intro)}</p>`);
  h.push(`<p style="margin:0 0 24px;">${a(links.tripUrl, "Open this plan on your phone")}</p>`);
  if (plan.bookNow.length) {
    h.push(`<div style="background:#fff7e0;border-left:4px solid #e0a800;padding:12px 14px;margin:0 0 24px;">`);
    h.push(`<p style="${sans}font-weight:700;margin:0 0 6px;">Book now.</p><ul style="margin:0;padding-left:18px;">`);
    for (const b of plan.bookNow) h.push(`<li style="margin:0 0 6px;">${a(b.url, b.title)}: ${esc(b.why)}</li>`);
    h.push(`</ul></div>`);
  }
  for (const d of plan.days) {
    h.push(`<h2 style="${sans}font-size:18px;margin:24px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px;">${esc(dayHeading(d))}</h2>`);
    const lab = labelsFor(d);
    for (const [k, s] of d.slots.entries()) {
      h.push(`<p style="margin:0 0 2px;${sans}font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;">${lab[k]}</p>`);
      h.push(`<p style="margin:0 0 2px;font-size:17px;font-weight:700;">${a(s.url, s.title)}<span style="font-weight:400;color:#6b7280;font-size:14px;"> ${esc(s.area)}</span></p>`);
      h.push(`<p style="margin:0 0 ${s.tour ? 4 : 14}px;">${esc(s.text)}</p>`);
      if (s.tour) h.push(`<p style="margin:0 0 14px;font-size:14px;">Tour option: ${a(s.tour.url, s.tour.title)} (GetYourGuide)</p>`);
    }
    if (d.rainSwap) h.push(`<p style="margin:0 0 14px;font-size:14px;color:#4b5563;">If it rains: ${a(d.rainSwap.url, d.rainSwap.title)} ${esc(d.rainSwap.text)}</p>`);
  }
  if (plan.tips?.length) {
    h.push(`<h2 style="${sans}font-size:18px;margin:24px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px;">Good to know</h2><ul style="margin:0 0 16px;padding-left:18px;">`);
    for (const x of plan.tips) h.push(`<li style="margin:0 0 8px;"><strong>${esc(x.title)}.</strong> ${esc(x.text)} ${a(x.url, "More")}</li>`);
    h.push(`</ul>`);
  }
  if (plan.hotels.length) {
    h.push(`<h2 style="${sans}font-size:18px;margin:24px 0 8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px;">Where to stay</h2><ul style="margin:0 0 16px;padding-left:18px;">`);
    for (const x of plan.hotels) h.push(`<li style="margin:0 0 6px;"><strong>${esc(x.name)}</strong>, ${esc(x.area)}: ${esc(x.priceNote)}. ${a(x.url, landing(x.url) === "Hotels.com" ? "Hotels.com" : "Hotel website")}</li>`);
    h.push(`</ul>`);
  }
  h.push(`<p style="${sans}font-size:12px;color:#6b7280;margin:24px 0 0;">${esc(disclosure)}</p>`);
  if (links.unsubscribeUrl) h.push(`<p style="${sans}font-size:12px;color:#6b7280;margin:8px 0 0;"><a href="${esc(links.unsubscribeUrl)}" style="color:#6b7280;">Unsubscribe</a></p>`);
  h.push(`</td></tr></table></td></tr></table></body></html>`);

  return { subject, html: h.join("\n"), text: t.join("\n") };
}
