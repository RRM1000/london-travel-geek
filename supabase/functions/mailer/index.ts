// The mailer: every scheduled or system email after the first itinerary (phases 5 to 7 of
// Projects/_briefs/active/LTG-NEWSLETTER-PLAN.md). Only pg_cron (through pg_net) calls it, with the service-role key.
// Deploy with verify_jwt = true.
//
// Routes (this file only wires them; each file owns its own):
//   GET|POST /countdown?kind=countdown-30|countdown-7|countdown-1&dry=1&date=YYYY-MM-DD   ./countdown.ts   daily 08:00 London
//   /weekly-draft?kind=, /weekly-approve, /weekly-send                                    ./weekly.ts      (Agent W)
//
// Secrets: BREVO_API_KEY, SENDER_EMAIL, SENDER_NAME, SITE_URL (optional). SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and
// SUPABASE_DB_URL are provided by Supabase.
import { json } from "./ctx.ts";
import type { Ctx, Route } from "./ctx.ts";
import { db, query } from "./ctx.ts";
import { routes as countdownRoutes } from "./countdown.ts";
import { routes as weeklyRoutes } from "./weekly.ts";

const ROUTES: Record<string, Route> = {
  ...countdownRoutes,
  ...weeklyRoutes,
};

/** True when the bearer token is the service-role key, or a JWT whose role claim is service_role. The platform has
 *  already checked the signature (verify_jwt = true); this stops the public anon key from running a send. */
function isServiceRole(req: Request): boolean {
  const tok = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!tok) return false;
  if (tok === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return true;
  try {
    const payload = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "service_role";
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  const route = ROUTES[`/${last}`];
  if (!route) return json({ ok: false, error: "not found" }, 404);
  if (!route.public && !isServiceRole(req)) return json({ ok: false, error: "forbidden" }, 403);
  const ctx: Ctx = { req, url, db, query, json };
  try {
    return await route.handler(ctx);
  } catch (e) {
    console.error(`mailer ${last}`, String(e));
    return json({ ok: false, error: "server" }, 500);
  }
});
