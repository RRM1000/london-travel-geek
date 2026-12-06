// What every mailer route receives. Deno only (the preview runner never imports this file).
//
// Contract for route files (countdown.ts, weekly.ts, ...):
//   export const routes: Record<string, Route> = { "/countdown": { handler } }      // weekly.ts exports its own table
//   handler(ctx) returns a Response; use ctx.json(body, status) for JSON.
// index.ts merges every file's table. A route is private unless it says `public: true`: private routes need the
// service-role key as the bearer token (the anon key is a valid JWT too, so verify_jwt alone is not enough).
// NOTE: with verify_jwt = true the platform rejects a request without a valid JWT before this code runs, so a
// `public: true` route is only reachable by a caller that sends the anon key. See the report.
import { createClient } from "jsr:@supabase/supabase-js@2";
import postgres from "npm:postgres@3";

export const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// Read-only SQL straight against the database, the way the itinerary engine reads it (SUPABASE_DB_URL is provided).
let sqlClient: ReturnType<typeof postgres> | undefined;
export const query = async (text: string, params: unknown[] = []) => {
  sqlClient ??= postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  // deno-lint-ignore no-explicit-any
  return [...await sqlClient.unsafe(text, params as never[])] as Record<string, any>[];
};

export interface Ctx {
  req: Request;
  url: URL;
  db: typeof db;
  query: typeof query;
  json: (body: unknown, status?: number) => Response;
}
export type Handler = (ctx: Ctx) => Promise<Response>;
export interface Route { handler: Handler; public?: boolean }

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
