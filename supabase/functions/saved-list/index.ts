// Saved lists for London Travel Geek (/my-list/). The routes and rules are in core.ts; this file is the
// database and Brevo. Deploy with verify_jwt off, because the public site calls it, after running the
// migration 20261228120000_saved_lists.sql. Uses the newsletter function's secrets: BREVO_API_KEY,
// SENDER_EMAIL, SENDER_NAME, SITE_URL.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handle, type List, type Store } from "./core.ts";
import type { SavedItem } from "./merge.ts";
import { listEmail } from "./email.ts";

const SITE = Deno.env.get("SITE_URL") ?? "https://www.londontravelgeek.co.uk";
const SENDER = ((Deno.env.get("SENDER_EMAIL") ?? "").match(/[^\s<>"'@]+@[^\s<>"'@]+\.[a-z]{2,}/i)?.[0]) ?? "events@londontravelgeek.co.uk";
const ORIGINS = [SITE, "https://londontravelgeek.co.uk"];
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const COLS = "id,email,key,view:view_key,items,version";
const must = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data;
};
const one = async (col: string, value: string) =>
  must(await db.from("saved_lists").select(COLS).eq(col, value).maybeSingle()) as unknown as List | null;
const DAY = 86_400_000;

const store: Store = {
  async forEmail(email) {
    const { error } = await db.from("saved_lists").insert({ email });
    if (error && error.code !== "23505") throw new Error(error.message);
    const list = await one("email", email);
    if (!list) throw new Error("saved list: not created");
    return list;
  },
  byKey: (key) => one("key", key),
  byView: (view) => one("view_key", view),
  async save(list, items) {
    const rows = must(await db.from("saved_lists")
      .update({ items, version: list.version + 1, used_at: new Date().toISOString() })
      .eq("id", list.id).eq("version", list.version).select("id"));
    return !!rows?.length;
  },
  async addBatch(listId, items) {
    const row = must(await db.from("saved_list_batches").insert({ list_id: listId, items }).select("token").single());
    return (row as { token: string }).token;
  },
  async dropBatch(token) { must(await db.from("saved_list_batches").delete().eq("token", token)); },
  async batch(token, listId) {
    const row = must(await db.from("saved_list_batches").select("items").eq("token", token).eq("list_id", listId).maybeSingle());
    return (row as { items: SavedItem[] } | null)?.items ?? null;
  },
  async sentSince(iso, listId) {
    let q = db.from("saved_list_batches").select("id", { count: "exact", head: true }).gte("created_at", iso);
    if (listId) q = q.eq("list_id", listId);
    const { count, error } = await q;
    if (error) throw new Error(error.message);
    return count ?? 0;
  },
  async remove(listId) { must(await db.from("saved_lists").delete().eq("id", listId)); },
  // What the privacy page promises: a list nobody opened goes after 30 days, an unused one after two years.
  async tidy() {
    const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
    must(await db.from("saved_lists").delete().is("used_at", null).lt("created_at", ago(30)));
    must(await db.from("saved_lists").delete().lt("used_at", ago(730)));
    must(await db.from("saved_list_batches").delete().lt("created_at", ago(30)));
  },
};

async function send(email: string, link: string, count: number) {
  const key = Deno.env.get("BREVO_API_KEY");
  if (!key) throw new Error("BREVO_API_KEY is not set");
  const mail = listEmail(link, count);
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: SENDER, name: Deno.env.get("SENDER_NAME") ?? "London Travel Geek" },
      to: [{ email }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text, tags: ["saved-list"],
    }),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : SITE,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
    "content-type": "application/json",
    "cache-control": "no-store",
  };
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(404, { ok: false, error: "not found" });
  try {
    const raw = await req.text();
    if (raw.length > 400_000) return reply(413, { ok: false, error: "too big" });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return reply(400, { ok: false, error: "bad request" }); }
    const route = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
    const r = await handle(route, body, { store, send, site: SITE });
    return reply(r.status, r.body);
  } catch (e) {
    console.error(String(e));
    return reply(500, { ok: false, error: "server" });
  }
});
