// POST|GET /mailer/countdown: the pre-trip countdown, run daily at 08:00 London time by pg_cron (see supabase/cron/mailer-jobs.sql).
//
// For each kind (countdown-1, then 7, then 30) it finds the trips that are due, builds the email, and sends it once. Who gets it:
// confirmed subscribers with the `countdown` list, and a trip with dates and a stored plan. A trip planned inside a window
// skips that email (planned 20 days out: no 30-day email), and nothing goes out once the trip has started.
// Nothing is sent twice: email_sends is unique on (subscriber_id, kind, ref = the trip's public_id).
// One run sends at most 250 emails; what is left goes on the next daily run (the 30- and 7-day windows allow a few days' catch-up).
//
// Query parameters:
//   kind=countdown-30|countdown-7|countdown-1   only this kind (default: all three)
//   dry=1                                       build and count, send nothing, log nothing
//   date=YYYY-MM-DD                             treat this as today (use with dry=1)
//   force=1                                     run even when it is not 08:00 in London
import { buildCountdown, KINDS, selectEligible } from "./countdown-build.ts";
import type { FetchJson, Kind } from "./countdown-build.ts";
import type { Ctx, Route } from "./ctx.ts";
import { londonHour, londonToday } from "../_shared/mail/dates.ts";
import { unsubscribeUrlFor } from "../_shared/mail/brevo.ts";
import { runBudget, sendOnce, wasSent } from "../_shared/mail/log.ts";

/** GET a JSON API with a short timeout. null on any failure, so a down source just drops its section. Cached for the run. */
function makeFetchJson(): FetchJson {
  const cache = new Map<string, Promise<unknown>>();
  return (url: string) => {
    if (!cache.has(url)) {
      cache.set(url, (async () => {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json", "user-agent": "londontravelgeek.co.uk mailer" } });
          return r.ok ? await r.json() : null;
        } catch { return null; }
      })());
    }
    return cache.get(url) as Promise<unknown | null>;
  };
}

async function handle(ctx: Ctx): Promise<Response> {
  const q = ctx.url.searchParams;
  const dry = q.get("dry") === "1";
  const force = q.get("force") === "1";
  const only = q.get("kind") as Kind | null;
  if (only && !KINDS.includes(only)) return ctx.json({ ok: false, error: "kind" }, 400);
  const today = dry && /^\d{4}-\d{2}-\d{2}$/.test(q.get("date") ?? "") ? q.get("date")! : londonToday();

  // pg_cron runs in UTC, so the job fires at 07:00 and 08:00 UTC and only the run that lands on 08:00 London goes ahead.
  if (!dry && !force && londonHour() !== 8) return ctx.json({ ok: true, skipped: "not 08:00 in London" });

  const budget = dry ? Infinity : await runBudget(ctx.db);
  const fetchJson = makeFetchJson();
  const result: Record<string, { due: number; sent: number; skipped: number; failed: number; empty: number }> = {};
  const wouldSend: string[] = [];
  let sent = 0, stop = false;

  for (const kind of only ? [only] : KINDS) {
    const r = (result[kind] = { due: 0, sent: 0, skipped: 0, failed: 0, empty: 0 });
    const trips = await selectEligible(ctx.query, kind, today);
    r.due = trips.length;
    for (const trip of trips) {
      if (stop || sent >= budget) break;                       // the rest goes on tomorrow's run
      if (!dry && trip.subscriber_id != null && await wasSent(ctx.db, trip.subscriber_id, kind, trip.public_id)) { r.skipped++; continue; }
      const unsubscribeUrl = unsubscribeUrlFor(trip.unsubscribe_token!);
      let mail;
      try {
        mail = await buildCountdown(kind, trip, { query: ctx.query, fetchJson, today, unsubscribeUrl });
      } catch (e) {
        console.error(`countdown build ${kind} ${trip.public_id}`, String(e));
        r.failed++;
        continue;
      }
      if (!mail) { r.empty++; continue; }
      if (dry) { r.sent++; wouldSend.push(`${kind} ${trip.public_id}: ${mail.subject}`); continue; }
      const res = await sendOnce(ctx.db, {
        subscriberId: trip.subscriber_id!, kind, ref: trip.public_id,
        mail: { to: trip.email!, subject: mail.subject, html: mail.html, text: mail.text, unsubscribeUrl, tags: [kind] },
      });
      if (res.status === "sent") { r.sent++; sent++; }
      else if (res.status === "skipped") r.skipped++;
      else {
        r.failed++;
        console.error(`countdown send ${kind} ${trip.public_id}`, res.error);
        if (res.fatal) stop = true;                            // bad key or quota: stop the whole run
      }
    }
  }
  return ctx.json({ ok: true, dry, today, budget: dry ? null : budget, sent, result, ...(dry ? { wouldSend } : {}) });
}

export const routes: Record<string, Route> = { "/countdown": { handler: handle } };
