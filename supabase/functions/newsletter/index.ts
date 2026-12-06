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
//
// Secrets (Supabase dashboard > Edge Functions > Secrets):
//   BREVO_API_KEY      required to send
//   SENDER_EMAIL       e.g. hello@londontravelgeek.co.uk (must be a verified Brevo sender)
//   SENDER_NAME        default "London Travel Geek"
//   BREVO_LIST_IDS     optional JSON, e.g. {"weekend":3,"on-sale":4}; confirmed contacts are added
//   SITE_URL           default https://www.londontravelgeek.co.uk
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from "jsr:@supabase/supabase-js@2";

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

function confirmEmail(confirmUrl: string, unsubUrl: string) {
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f3ee;font-family:Arial,Helvetica,sans-serif;color:#1d1d1b">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px"><tr><td style="padding:28px">
<p style="margin:0 0 6px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#8a5a2b">London Travel Geek</p>
<h1 style="margin:0 0 16px;font-size:22px">Confirm your email</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.5">Press the button to confirm this address. Nothing is sent until you do.</p>
<p style="margin:0 0 24px"><a href="${confirmUrl}" style="display:inline-block;background:#1d1d1b;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">Confirm my email</a></p>
<p style="margin:0;font-size:13px;line-height:1.5;color:#6b6b6b">If you didn't sign up on londontravelgeek.co.uk, ignore this email and you won't hear from us. <a href="${unsubUrl}" style="color:#6b6b6b">Remove this address</a>.</p>
</td></tr></table></body></html>`;
  const text = `Confirm your email for London Travel Geek:\n${confirmUrl}\n\nIf you didn't sign up, ignore this email. Remove this address: ${unsubUrl}\n`;
  return { html, text };
}

async function subscribe(req: Request) {
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, { ok: false, error: "bad request" }, 400); }
  if (b.website) return json(req, { ok: true }); // honeypot: bots fill the hidden field
  const email = String(b.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) return json(req, { ok: false, error: "email" }, 400);
  const lists = clean(b.lists, LISTS);
  const interests = clean(b.interests);
  const source = String(b.source ?? "").slice(0, 200) || null;
  const consent = String(b.consent ?? "").slice(0, 500) || null;

  const { data: existing } = await db.from("subscribers").select("*").eq("email", email).maybeSingle();
  let row = existing;
  if (!row) {
    const { data, error } = await db.from("subscribers")
      .insert({ email, lists, interests, source, consent_text: consent }).select("*").single();
    if (error) return json(req, { ok: false, error: "save" }, 500);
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
  if (row.status === "confirmed") return json(req, { ok: true, status: "confirmed" });

  // One confirmation email per address per 10 minutes, so the form can't be used to flood someone.
  const last = row.confirm_sent_at ? Date.parse(row.confirm_sent_at) : 0;
  if (Date.now() - last < 10 * 60 * 1000) return json(req, { ok: true, status: "pending" });

  const confirmUrl = `${FN}/confirm?t=${row.confirm_token}`;
  const unsubUrl = `${FN}/unsubscribe?t=${row.unsubscribe_token}`;
  const { html, text } = confirmEmail(confirmUrl, unsubUrl);
  try {
    const sent = await brevo("/smtp/email", {
      sender: { email: SENDER, name: Deno.env.get("SENDER_NAME") ?? "London Travel Geek" },
      to: [{ email }],
      subject: "Confirm your email for London Travel Geek",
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
    return json(req, { ok: false, error: "send" }, 502);
  }
  return json(req, { ok: true, status: "pending" });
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
