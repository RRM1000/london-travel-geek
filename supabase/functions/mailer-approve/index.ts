// The public door to the weekly-edition approval, for the site page /newsletter/approve/?t=<token>.
// Deploy with verify_jwt = false, like the newsletter function: the browser has no JWT. The 64-character token is
// the only secret, an edition can be approved once, and this function runs nothing but the one route in ../mailer/weekly.ts.
// Everything else on the mailer (drafting, sending, countdowns) stays behind the service-role key.
//
//   GET  /mailer-approve?t=<token>               the draft: subject, intro, status, recipient count
//   POST /mailer-approve?t=<token>  {intro}      saves the intro, approves, starts the first batch of sends
import { db, json, query } from "../mailer/ctx.ts";
import { routes } from "../mailer/weekly.ts";

const SITE = Deno.env.get("SITE_URL") ?? "https://www.londontravelgeek.co.uk";
const ORIGINS = [SITE, "https://londontravelgeek.co.uk", "http://localhost:4400", "http://localhost:4321"];

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : SITE,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  try {
    const res = await routes["/weekly-approve"].handler({ req, url: new URL(req.url), db, query, json });
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors(req))) headers.set(k, v);
    headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, headers });
  } catch (e) {
    console.error("mailer-approve", String(e));
    return new Response(JSON.stringify({ ok: false, error: "server" }), { status: 500, headers: { ...cors(req), "content-type": "application/json" } });
  }
});
