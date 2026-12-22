// Newsletter sign-up, confirm and unsubscribe for London Travel Geek (phase 1 of
// Projects/_briefs/active/LTG-NEWSLETTER-PLAN.md). Our subscribers table is the master list;
// Brevo only sends mail and, once confirmed, holds a copy of the contact for newsletters.
//
// Routes (deployed with verify_jwt off, because the public site calls it):
//   POST /newsletter/subscribe     {email, lists[], interests[], source, consent, website}
//   GET  /newsletter/confirm?t=...       -> redirect to /newsletter/confirmed/
//   GET  /newsletter/unsubscribe?t=...   -> redirect to the site page /newsletter/unsubscribe/?t=..., which has a
//                                           button; a GET never unsubscribes, because mail scanners open links
//   POST /newsletter/unsubscribe?t=...   unsubscribes (the page button, and RFC 8058 one-click mail clients)
//   POST /newsletter/plan                {email, website, source, lists[], consent, answers: TripAnswers}
//                                        builds the itinerary (../_shared/itinerary), stores it in trips.plan,
//                                        emails it once through Brevo, returns {id}
//   GET  /newsletter/trip?id=<public_id> the stored plan as JSON, or 404
//
// Secrets (Supabase dashboard > Edge Functions > Secrets):
//   BREVO_API_KEY      required to send
//   SENDER_EMAIL       e.g. hello@londontravelgeek.co.uk (must be a verified Brevo sender)
//   SENDER_NAME        default "London Travel Geek"
//   BREVO_LIST_IDS     optional JSON, e.g. {"weekend":3,"on-sale":4}; confirmed contacts are added
//   SITE_URL           default https://www.londontravelgeek.co.uk
// SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_DB_URL are provided by Supabase (the last is
// how the itinerary engine runs its read-only SQL).
import { createClient } from "jsr:@supabase/supabase-js@2";
import postgres from "npm:postgres@3";
import type { Interest, Plan, TripAnswers } from "../_shared/itinerary/types.ts";
import { buildPlan } from "../_shared/itinerary/engine.ts";
import { renderEmail } from "../_shared/itinerary/render.ts";
import { button, frame } from "../_shared/mail/brand.ts";
import { loadPlannerData } from "../_shared/itinerary/data.ts";

const SITE = Deno.env.get("SITE_URL") ?? "https://www.londontravelgeek.co.uk";
const FN = `${Deno.env.get("SUPABASE_URL")}/functions/v1/newsletter`;
// Tolerates a secret pasted with spaces, quotes or a display name; events@ is the verified sender.
const SENDER = ((Deno.env.get("SENDER_EMAIL") ?? "").match(/[^\s<>"'@]+@[^\s<>"'@]+\.[a-z]{2,}/i)?.[0]) ?? "events@londontravelgeek.co.uk";
const LISTS = ["countdown", "weekend", "on-sale", "deals", "new-guides"];
const ORIGINS = [SITE, "https://londontravelgeek.co.uk", "http://localhost:4400", "http://localhost:4321"];

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : SITE,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}
const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "content-type": "application/json" } });
const redirect = (path: string) => new Response(null, { status: 303, headers: { location: `${SITE}${path}` } });

const clean = (a: unknown, allowed?: string[]) =>
  (Array.isArray(a) ? a : []).map(String).map((s) => s.trim().toLowerCase().slice(0, 40))
    .filter((s) => s && (!allowed || allowed.includes(s))).slice(0, 20);

async function brevo(path: string, body: unknown, method = "POST") {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) throw new Error("BREVO_API_KEY is not set");
  const r = await fetch(`https://api.brevo.com/v3${path}`, {
    method,
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok && r.status !== 204) throw new Error(`Brevo ${path} ${r.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

const LIST_LINES: Record<string, string> = {
  weekend: "<strong>This weekend in London</strong>, every week: what's on, what's free and the restaurant deals.",
  "on-sale": "<strong>On sale this week</strong>, on Mondays: shows and events before their tickets go on sale.",
  deals: "<strong>London deals</strong>, monthly: offers at restaurants and bars we recommend.",
  "new-guides": "<strong>New guides</strong>, monthly: what we published.",
  countdown: "<strong>Your trip countdown</strong>: what to book a month before, what's on that week, and travel news the day before.",
};

function confirmEmail(confirmUrl: string, unsubUrl: string, lists: string[]) {
  const lines = lists.map((l) => LIST_LINES[l]).filter(Boolean);
  const html = frame({
    title: "Confirm your email",
    preheader: "One press and your London emails start.",
    body: `<p style="margin:0 0 14px;font-size:17px;">${lines.length ? "You asked for:" : "Press the button to confirm this address."}</p>`
      + (lines.length ? `<ul style="margin:0 0 18px;padding-left:20px;">${lines.map((l) => `<li style="margin:0 0 8px;">${l}</li>`).join("")}</ul>` : "")
      + `<p style="margin:0 0 16px;">Press the button and they start with the next edition. Nothing is sent until you do.</p>`
      + button(confirmUrl, "Yes, send them to me")
      + `<p style="margin:0;font-size:14px;color:#5a6a7d;">If you didn't sign up on londontravelgeek.co.uk, ignore this email and you won't hear from us.</p>`,
    unsubscribeUrl: unsubUrl,
    unsubscribeLabel: "Remove this address",
    campaign: "confirm",
  });
  const text = `Confirm your London Travel Geek emails:
${confirmUrl}

If you didn't sign up, ignore this email. Remove this address: ${unsubUrl}
`;
  return { html, text };
}

async function subscribe(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, { ok: false, error: "bad request" }, 400); }
  if (b.website) return json(req, { ok: true }); // honeypot: bots fill the hidden field
  // Bots also post an address on its own, straight to this route. Every form sends its source and a list.
  if (!b.source || !clean(b.lists, LISTS).length) return json(req, { ok: false, error: "bad request" }, 400);
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) return json(req, { ok: false, error: "email" }, 400);
  // The countdown needs a trip with dates, which only /plan carries.
  const lists = clean(b.lists, LISTS).filter((l) => l !== "countdown");
  const interests = clean(b.interests);
  const source = String(b.source ?? "").slice(0, 200) || null;
  const consent = String(b.consent ?? "").slice(0, 500) || null;

  const row = await upsertSubscriber(email, lists, interests, source, consent);
  if (!row) return json(req, { ok: false, error: "save" }, 500);
  if (row.status === "confirmed") return json(req, { ok: true, status: "confirmed" });

  const sent = await sendConfirm(row);
  if (sent === "failed") return json(req, { ok: false, error: "send" }, 502);
  return json(req, { ok: true, status: "pending" });
}

// Create the subscriber, or merge the new lists and interests into the existing row. A previously
// unsubscribed address goes back to pending, so it must confirm again.
async function upsertSubscriber(
  email: string, lists: string[], interests: string[], source: string | null, consent: string | null,
) {
  const { data: existing } = await db.from("subscribers").select("*").eq("email", email).maybeSingle();
  let row = existing;
  if (!row) {
    const { data, error } = await db.from("subscribers")
      .insert({ email, lists, interests, source, consent_text: consent }).select("*").single();
    if (error) return null;
    row = data;
  } else {
    const merged = {
      lists: [...new Set([...(row.lists ?? []), ...lists])],
      interests: [...new Set([...(row.interests ?? []), ...interests])],
      consent_text: consent ?? row.consent_text,
      status: row.status === "unsubscribed" ? "pending" : row.status,
      updated_at: new Date().toISOString(),
    };
    const { data } = await db.from("subscribers").update(merged).eq("id", row.id).select("*").single();
    row = data ?? row;
  }
  return row;
}

// The double opt-in email. One per address per 10 minutes, so the form can't be used to flood someone.
async function sendConfirm(row: Record<string, any>): Promise<"sent" | "throttled" | "failed"> {
  const last = row.confirm_sent_at ? Date.parse(row.confirm_sent_at) : 0;
  if (Date.now() - last < 10 * 60 * 1000) return "throttled";

  const confirmUrl = `${FN}/confirm?t=${row.confirm_token}`;
  const unsubUrl = `${FN}/unsubscribe?t=${row.unsubscribe_token}`;
  const { html, text } = confirmEmail(confirmUrl, unsubUrl, row.lists ?? []);
  try {
    const sent = await brevo("/smtp/email", {
      sender: { email: SENDER, name: Deno.env.get("SENDER_NAME") ?? "London Travel Geek" },
      to: [{ email: row.email }],
      subject: "Confirm your London emails",
      htmlContent: html,
      textContent: text,
      headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      tags: ["confirm"],
    });
    await db.from("subscribers").update({ confirm_sent_at: new Date().toISOString() }).eq("id", row.id);
    await db.from("email_sends").upsert(
      { subscriber_id: row.id, kind: "confirm", ref: new Date().toISOString().slice(0, 10), provider_id: sent.messageId ?? null },
      { onConflict: "subscriber_id,kind,ref" },
    );
  } catch (e) {
    console.error(String(e), `sender=${SENDER}`);
    return "failed";
  }
  return "sent";
}

// ---- Trip planner: POST /plan and GET /trip -------------------------------------------------
const INTERESTS = ["museums", "art", "science", "history-royalty", "theatre", "food-markets", "nightlife", "shopping",
  "parks-walks", "film", "harry-potter", "day-trips", "sport", "views", "free", "family"];
// Optional narrowing per ticked interest (TripAnswers.subs). Anything else is dropped.
const CUISINES = ["italian", "chinese", "japanese", "indian", "korean", "thai", "vietnamese", "middle-eastern", "turkish",
  "greek", "mexican", "spanish", "french", "caribbean", "british"];
const SUBS: Record<string, string[]> = {
  "food-markets": [...CUISINES.map((c) => `cuisine:${c}`), "street-food", "pubs", "markets"],
  shopping: ["high-street", "luxury", "department-stores", "vintage", "malls", "antiques"],
  film: ["screenings", "filming-locations", "studio-tours"],
  "day-trips": ["castles-palaces", "cities", "coast", "theme-parks", "film"],
  museums: ["art", "science", "history"],
  sport: ["football", "rugby", "tennis", "cricket"],
  art: ["old-masters", "modern", "british", "street-art"],
  theatre: ["musicals", "plays", "comedy", "dance"],
  "history-royalty": ["palaces", "military", "churches", "ancient", "literary"],
  "parks-walks": ["big-parks", "gardens", "walks", "water", "swimming"],
  views: ["free", "paid"],
};
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? v as T : null;
const isoDay = (v: unknown): string | null => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
};
const londonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T12:00:00Z`) / 86400000);

// Checks the form's answers and returns a TripAnswers, or null if anything is off.
function parseAnswers(a: unknown): TripAnswers | null {
  if (!a || typeof a !== "object") return null;
  const x = a as Record<string, unknown>;
  // An old stored or cached form may still send "film-harry-potter": it means both.
  const rawInterests = (Array.isArray(x.interests) ? x.interests : []).flatMap((i) =>
    i === "film-harry-potter" ? ["film", "harry-potter"] : [i]);
  const interests = [...new Set(clean(rawInterests, INTERESTS))] as Interest[];
  const budget = oneOf(x.budget, ["shoestring", "mid", "treat"] as const);
  const children = oneOf(x.children, ["none", "under5", "5to11", "teens"] as const);
  const pace = oneOf(x.pace, ["relaxed", "packed"] as const);
  if (!budget || !children || !pace || typeof x.firstVisit !== "boolean") return null;

  const out: TripAnswers = { interests, budget, children, pace, firstVisit: x.firstVisit, stay: { kind: "unknown" } };
  if (x.arrive || x.depart) {
    const arrive = isoDay(x.arrive), depart = isoDay(x.depart);
    if (!arrive || !depart || arrive < londonToday() || depart < arrive) return null;
    const days = dayNumber(depart) - dayNumber(arrive) + 1;
    if (days > 7) return null;
    out.arrive = arrive;
    out.depart = depart;
  } else {
    const days = Number(x.days);
    if (!Number.isInteger(days) || days < 1 || days > 7) return null;
    out.days = days;
  }

  // Sub-options only count under an interest that is ticked, and only the values listed above.
  if (x.subs && typeof x.subs === "object" && !Array.isArray(x.subs)) {
    const subs: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(x.subs as Record<string, unknown>)) {
      if (!(interests as string[]).includes(k) || !SUBS[k]) continue;
      const picked = [...new Set(clean(v, SUBS[k]))];
      if (picked.length) subs[k] = picked;
    }
    if (Object.keys(subs).length) out.subs = subs as TripAnswers["subs"];
  }

  // Top priorities: only interests that are ticked.
  const loves = [...new Set(clean(x.loves, interests as string[]))] as Interest[];
  if (loves.length) out.loves = loves;

  // How many day trips: a whole number from 0 to 3, nothing else.
  if (x.dayTrips !== undefined && x.dayTrips !== null) {
    if (typeof x.dayTrips !== "number" || !Number.isInteger(x.dayTrips) || x.dayTrips < 0 || x.dayTrips > 3) return null;
    (out as TripAnswers & { dayTrips?: number }).dayTrips = x.dayTrips;
  }

  const s = x.stay as Record<string, unknown> | undefined;
  if (s && s.kind === "area") {
    if (typeof s.area !== "string" || !/^[a-z0-9-]{2,40}$/.test(s.area)) return null;
    out.stay = { kind: "area", area: s.area };
  } else if (s && s.kind === "suggest") {
    const hotelBudget = oneOf(s.hotelBudget, ["budget", "mid", "luxury"] as const);
    if (!hotelBudget) return null;
    out.stay = { kind: "suggest", hotelBudget };
  }
  return out;
}

// Runs the engine's read-only SQL straight against the database (SUPABASE_DB_URL is provided by Supabase).
let sqlClient: ReturnType<typeof postgres> | undefined;
const query = async (text: string, params: unknown[] = []) => {
  sqlClient ??= postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  return [...await sqlClient.unsafe(text, params as never[])] as Record<string, any>[];
};

async function plan(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, { ok: false, error: "bad request" }, 400); }
  if (b.website) return json(req, { ok: true }); // honeypot
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) return json(req, { ok: false, error: "email" }, 400);
  const answers = parseAnswers(b.answers);
  if (!answers) return json(req, { ok: false, error: "answers" }, 400);

  // The countdown runs off the arrival date, so a plan by number of days can't join it.
  const lists = clean(b.lists, LISTS).filter((l) => l !== "countdown" || !!answers.arrive);
  const source = String(b.source ?? "").slice(0, 200) || "plan-my-trip";
  const consent = lists.length ? String(b.consent ?? "").slice(0, 500) || null : null;

  // The itinerary is sent because they asked for it. Marketing lists are different: only those ticked
  // are added, and each goes through double opt-in exactly as /subscribe does.
  let row: Record<string, any> | null;
  if (lists.length) {
    row = await upsertSubscriber(email, lists, answers.interests, source, consent);
  } else {
    const { data: existing } = await db.from("subscribers").select("*").eq("email", email).maybeSingle();
    row = existing;
    if (!row) {
      const { data } = await db.from("subscribers").insert({ email, lists: [], interests: [], source }).select("*").single();
      row = data;
    }
  }
  if (!row) return json(req, { ok: false, error: "save" }, 500);

  // One plan per address per 10 minutes, so the form can't be used to flood someone's inbox.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: recent } = await db.from("trips").select("id").eq("subscriber_id", row.id).gte("created_at", since).limit(1);
  if (recent?.length) return json(req, { ok: false, error: "wait" }, 429);
  // At most three plans per address a day, and 200 plans a day overall (Brevo's free plan sends 300).
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count: mine } = await db.from("trips").select("id", { count: "exact", head: true }).eq("subscriber_id", row.id).gte("created_at", dayAgo);
  if ((mine ?? 0) >= 3) return json(req, { ok: false, error: "wait" }, 429);
  const { count: all } = await db.from("trips").select("id", { count: "exact", head: true }).gte("created_at", dayAgo);
  if ((all ?? 0) >= 200) return json(req, { ok: false, error: "busy" }, 503);

  const days = answers.arrive && answers.depart ? dayNumber(answers.depart) - dayNumber(answers.arrive) + 1 : answers.days;
  const { data: trip, error } = await db.from("trips").insert({
    subscriber_id: row.id, arrive: answers.arrive ?? null, depart: answers.depart ?? null, days, answers,
  }).select("id,public_id").single();
  if (error || !trip) return json(req, { ok: false, error: "save" }, 500);

  let built: Plan;
  try {
    built = buildPlan(answers, await loadPlannerData(query), londonToday());
    const { error: upErr } = await db.from("trips").update({ plan: built }).eq("id", trip.id);
    if (upErr) throw new Error(upErr.message);
  } catch (e) {
    console.error("plan build", String(e));
    await db.from("trips").delete().eq("id", trip.id);
    return json(req, { ok: false, error: "build" }, 500);
  }

  if (lists.length && row.status !== "confirmed") await sendConfirm(row);

  const unsubUrl = `${FN}/unsubscribe?t=${row.unsubscribe_token}`;
  const mail = renderEmail(built, { tripUrl: `${SITE}/my-trip/?id=${trip.public_id}`, unsubscribeUrl: unsubUrl });
  try {
    const sent = await brevo("/smtp/email", {
      sender: { email: SENDER, name: Deno.env.get("SENDER_NAME") ?? "London Travel Geek" },
      to: [{ email }],
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
      headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      tags: ["itinerary"],
    });
    await db.from("email_sends").upsert(
      { subscriber_id: row.id, kind: "itinerary", ref: trip.public_id, provider_id: sent.messageId ?? null },
      { onConflict: "subscriber_id,kind,ref" },
    );
  } catch (e) {
    console.error(String(e), `sender=${SENDER}`);
    // The plan exists and its page works, so hand back the id with the failure.
    return json(req, { ok: false, error: "send", id: trip.public_id }, 502);
  }
  return json(req, { ok: true, id: trip.public_id });
}

async function trip(req: Request, id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) return json(req, { ok: false, error: "not found" }, 404);
  const { data } = await db.from("trips").select("plan").eq("public_id", id).maybeSingle();
  if (!data?.plan) return json(req, { ok: false, error: "not found" }, 404);
  return new Response(JSON.stringify(data.plan), {
    status: 200,
    headers: { ...cors(req), "content-type": "application/json", "cache-control": "private, max-age=60" },
  });
}

async function confirm(token: string) {
  if (!token) return redirect("/newsletter/confirmed/?error=1");
  const { data: row } = await db.from("subscribers").select("*").eq("confirm_token", token).maybeSingle();
  if (!row) return redirect("/newsletter/confirmed/?error=1");
  if (row.status !== "confirmed") {
    await db.from("subscribers").update({ status: "confirmed", confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", row.id);
  }
  // Copy the contact into the Brevo lists they ticked, for newsletters sent from Brevo.
  try {
    const ids: Record<string, number> = JSON.parse(Deno.env.get("BREVO_LIST_IDS") ?? "{}");
    const listIds = (row.lists ?? []).map((l: string) => ids[l]).filter(Boolean);
    if (listIds.length) await brevo("/contacts", { email: row.email, listIds, updateEnabled: true, attributes: { INTERESTS: (row.interests ?? []).join(", ") } });
  } catch (e) { console.error(String(e)); }
  return redirect("/newsletter/confirmed/");
}

async function unsubscribe(token: string) {
  if (!token) return false;
  const { data: row } = await db.from("subscribers").select("id,email").eq("unsubscribe_token", token).maybeSingle();
  if (!row) return false;
  await db.from("subscribers").update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", row.id);
  // Stop Brevo mailing them too. 404 just means they were never copied into Brevo.
  try { await brevo(`/contacts/${encodeURIComponent(row.email)}`, { emailBlacklisted: true }, "PUT"); } catch (e) { if (!String(e).includes(" 404")) console.error(String(e)); }
  return true;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const route = url.pathname.split("/").filter(Boolean).pop();
  const token = url.searchParams.get("t") ?? "";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  try {
    if (route === "subscribe" && req.method === "POST") return await subscribe(req);
    if (route === "plan" && req.method === "POST") return await plan(req);
    if (route === "trip" && req.method === "GET") return await trip(req, url.searchParams.get("id") ?? "");
    if (route === "confirm" && req.method === "GET") return await confirm(token);
    if (route === "unsubscribe") {
      if (req.method !== "POST") return redirect(`/newsletter/unsubscribe/?t=${encodeURIComponent(token)}`);
      const ok = await unsubscribe(token);
      return json(req, { ok }, ok ? 200 : 404);
    }
    return json(req, { ok: false, error: "not found" }, 404);
  } catch (e) {
    console.error(String(e));
    return json(req, { ok: false, error: "server" }, 500);
  }
});
