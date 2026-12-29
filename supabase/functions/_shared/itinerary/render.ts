// Turns a Plan into the itinerary email: subject, HTML (inline styles, table layout) and plain text.
import type { Plan, Slot } from "./types.ts";
import { C, SANS, SERIF, button, frame, heading } from "../mail/brand.ts";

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
  return d.slots.map((s) => {
    if (s.kind === "boat" && s.slot !== "evening") return "By boat";
    return s.slot === "afternoon" && aft++ > 0 ? "Late afternoon" : LABEL[s.slot];
  });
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
    t.push("BOOK THESE BEFORE YOU GO");
    for (const b of plan.bookNow) t.push(`- ${b.title}: ${b.why} ${b.url}`);
    t.push("");
  }
  for (const d of plan.days) {
    t.push(dayHeading(d).toUpperCase());
    const lab = labelsFor(d);
    for (const [k, s] of d.slots.entries()) {
      t.push(`${lab[k]}: ${s.title}${s.area ? ` (${s.area})` : ""}${s.saved ? " - from your list" : ""}`);
      t.push(`  ${s.text}`);
      t.push(`  ${s.url}`);
      if (s.tour) t.push(`  ${s.kind === "boat" ? "Tickets" : "Tour option"} on GetYourGuide: ${s.tour.title} ${s.tour.url}`);
      if (s.alt) t.push(`  Backup: ${s.alt.title}. ${s.alt.text} ${s.alt.url}`);
    }
    if (d.rainSwap) t.push(`If it rains: ${d.rainSwap.title} ${d.rainSwap.text} ${d.rainSwap.url}`);
    t.push("");
  }
  if (plan.saved?.left.length) {
    t.push("ALSO ON YOUR LIST");
    for (const x of plan.saved.left) t.push(`- ${x.title}.${x.text ? ` ${x.text}` : ""} ${x.url}`);
    t.push("");
  }
  if (plan.walks?.length) {
    t.push("FANCY A WALK INSTEAD?");
    for (const x of plan.walks) t.push(`- ${x.title}. ${x.text} ${x.url}`);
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

  // ---------- html (brand frame from ../mail/brand.ts)
  const a = (url: string, label: string, style = `color:${C.accentDeep};font-weight:600;`) =>
    `<a href="${esc(url)}"${rel(url)} style="${style}">${esc(label)}</a>`;
  const h: string[] = [];
  h.push(`<p class="m-lg" style="margin:0 0 6px;font-size:17px;">${esc(plan.intro)}</p>`);
  h.push(button(links.tripUrl, "Open this plan on your phone", rel(links.tripUrl)));
  if (plan.bookNow.length) {
    h.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;"><tr><td style="background:#fffaf0;border:1px solid #ecd9ae;border-radius:10px;padding:16px 18px;">`);
    h.push(`<p style="${SANS}font-size:17px;font-weight:700;color:${C.ink};margin:0 0 4px;">Book these before you go.</p>`);
    h.push(`<p style="${SANS}font-size:14px;color:${C.muted};margin:0 0 8px;">They sell out or need a timed ticket. Each line says when you are there, or when bookings open.</p><ul style="margin:0;padding-left:20px;">`);
    for (const b of plan.bookNow) h.push(`<li style="margin:0 0 8px;">${a(b.url, b.title)}: ${esc(b.why)}</li>`);
    h.push(`</ul></td></tr></table>`);
  }
  for (const d of plan.days) {
    const when = d.date ? `${d.weekday} ${dayMonthYear(d.date)}` : "";
    const areas = d.areas.length > 1 ? `${d.areas.slice(0, -1).join(", ")} and ${d.areas[d.areas.length - 1]}` : (d.areas[0] ?? "");
    h.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;border:1px solid ${C.lineStrong};border-radius:10px;border-collapse:separate;">`);
    h.push(`<tr><td style="background:${C.bg};border-bottom:1px solid ${C.line};border-radius:9px 9px 0 0;padding:14px 18px;">`
      + `<p style="${SANS}font-size:14px;color:${C.muted};margin:0;">Day ${d.n}${when ? ` · ${esc(when)}` : ""}</p>`
      + `<p class="m-xl" style="${SERIF}font-size:21px;font-weight:700;color:${C.ink};margin:2px 0 0;">${esc(areas.charAt(0).toUpperCase() + areas.slice(1))}</p></td></tr>`);
    const lab = labelsFor(d);
    const last = d.slots.length - 1;
    for (const [k, sl] of d.slots.entries()) {
      const border = k ? `border-top:1px solid ${C.line};` : "";
      const round = k === last && !d.rainSwap ? "border-radius:0 0 9px 9px;" : "";
      h.push(`<tr><td style="padding:16px 18px;${border}${round}">`
        + `<p style="${SANS}font-size:14px;color:${C.muted};margin:0 0 2px;">${lab[k]}</p>`
        + `<p class="m-lg" style="margin:0 0 4px;font-size:18px;font-weight:700;line-height:1.3;">${a(sl.url, sl.title, `color:${C.ink};font-weight:700;text-decoration:none;`)}<span style="${SANS}font-weight:400;color:${C.muted};font-size:13px;"> · ${esc([sl.area, sl.saved ? "from your list" : ""].filter(Boolean).join(" · "))}</span></p>`
        + `<p style="margin:0;">${esc(sl.text)}</p>`
        + (sl.tour ? `<p style="${SANS}margin:8px 0 0;font-size:14px;">${sl.kind === "boat" ? "Tickets" : "Tour option"}: ${a(sl.tour.url, sl.tour.title)} (GetYourGuide)</p>` : "")
        + (sl.alt ? `<p style="${SANS}margin:8px 0 0;font-size:14px;color:${C.inkSoft};"><strong>Backup:</strong> ${a(sl.alt.url, sl.alt.title)}. ${esc(sl.alt.text)}</p>` : "")
        + `</td></tr>`);
    }
    if (d.rainSwap) {
      h.push(`<tr><td style="padding:12px 16px;background:${C.bg};border-top:1px solid ${C.line};border-radius:0 0 9px 9px;${SANS}font-size:14px;color:${C.inkSoft};"><strong>If it rains:</strong> ${a(d.rainSwap.url, d.rainSwap.title)}. ${esc(d.rainSwap.text)}</td></tr>`);
    }
    h.push(`</table>`);
  }
  if (plan.saved?.left.length) {
    h.push(heading("Also on your list"));
    h.push(`<ul style="margin:0 0 16px;padding-left:20px;">`);
    for (const x of plan.saved.left) h.push(`<li style="margin:0 0 10px;">${a(x.url, x.title)}${x.text ? `. ${esc(x.text)}` : ""}</li>`);
    h.push(`</ul>`);
  }
  if (plan.walks?.length) {
    h.push(heading("Fancy a walk instead?"));
    h.push(`<ul style="margin:0 0 16px;padding-left:20px;">`);
    for (const x of plan.walks) h.push(`<li style="margin:0 0 10px;"><strong>${a(x.url, x.title, `color:${C.ink};font-weight:700;`)}</strong>. ${esc(x.text)}</li>`);
    h.push(`</ul>`);
  }
  if (plan.tips?.length) {
    h.push(heading("Good to know"));
    h.push(`<ul style="margin:0 0 16px;padding-left:20px;">`);
    for (const x of plan.tips) h.push(`<li style="margin:0 0 10px;"><strong style="color:${C.ink};">${esc(x.title)}.</strong> ${esc(x.text)} ${a(x.url, "More")}</li>`);
    h.push(`</ul>`);
  }
  if (plan.hotels.length) {
    h.push(heading("Where to stay"));
    h.push(`<ul style="margin:0 0 16px;padding-left:20px;">`);
    for (const x of plan.hotels) h.push(`<li style="margin:0 0 10px;"><strong style="color:${C.ink};">${esc(x.name)}</strong>, ${esc(x.area)}: ${esc(x.priceNote)}. ${a(x.url, landing(x.url) === "Hotels.com" ? "Hotels.com" : "Hotel website")}</li>`);
    h.push(`</ul>`);
  }
  const html = frame({
    title: plan.title,
    eyebrow: "Your London plan",
    preheader: plan.intro.slice(0, 120),
    body: h.join("\n"),
    footerNote: esc(disclosure),
    unsubscribeUrl: links.unsubscribeUrl,
    campaign: "itinerary",
  });

  return { subject, html, text: t.join("\n") };
}
