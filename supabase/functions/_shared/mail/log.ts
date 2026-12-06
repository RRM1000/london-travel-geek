// The email_sends guard: nothing is sent twice, and no run goes over Brevo's free-plan limit.
//
// email_sends has unique (subscriber_id, kind, ref). A send first CLAIMS its row; only the run that inserted the
// row sends, so two overlapping runs can never both send. If Brevo then fails, the claim is released so the next
// run tries again. `ref` is the trip public_id for countdowns, and the edition week or id for weekly emails.
//
// Typical use:
//   const budget = await runBudget(db);                          // at most 250, fewer if the day is nearly used up
//   const res = await sendOnce(db, { subscriberId, kind, ref, mail: { to, subject, html, text, unsubscribeUrl, tags: [kind] } });
//   // res.status is "sent" | "skipped" (already sent) | "failed"; res.fatal means stop the run.
import { BrevoError, sendMail } from "./brevo.ts";
import type { OutMail } from "./brevo.ts";

// deno-lint-ignore no-explicit-any
type Db = any;   // the supabase-js client, created with the service-role key

/** Brevo's free plan sends 300 a day. Every sender caps one run at this and leaves the rest for the next run. */
export const RUN_CAP = 250;
export const DAILY_LIMIT = 300;

/** How many emails the log holds for the last 24 hours (every kind, including confirmations and itineraries).
 *  A rolling day is stricter than Brevo's calendar day, so the 300 limit is never crossed. */
export async function sentToday(db: Db): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db.from("email_sends").select("id", { count: "exact", head: true }).gte("sent_at", since);
  return count ?? 0;
}

/** The number this run may still send: RUN_CAP, or less when the day's 300 is nearly gone. */
export async function runBudget(db: Db): Promise<number> {
  return Math.max(0, Math.min(RUN_CAP, DAILY_LIMIT - await sentToday(db)));
}

/** Has this exact email already been sent (or claimed by a running send)? */
export async function wasSent(db: Db, subscriberId: number, kind: string, ref: string): Promise<boolean> {
  const { data } = await db.from("email_sends").select("id").eq("subscriber_id", subscriberId).eq("kind", kind).eq("ref", ref).limit(1);
  return !!data?.length;
}

/** Claims the (subscriber, kind, ref) row. Returns the row id, or null if it was already there. */
export async function claim(db: Db, subscriberId: number, kind: string, ref: string): Promise<number | null> {
  const { data, error } = await db.from("email_sends")
    .upsert({ subscriber_id: subscriberId, kind, ref }, { onConflict: "subscriber_id,kind,ref", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`email_sends claim: ${error.message}`);
  return data?.[0]?.id ?? null;
}
export async function markSent(db: Db, id: number, providerId: string | null) {
  await db.from("email_sends").update({ provider_id: providerId, sent_at: new Date().toISOString() }).eq("id", id);
}
export async function release(db: Db, id: number) {
  await db.from("email_sends").delete().eq("id", id);
}

export interface SendOnceResult { status: "sent" | "skipped" | "failed"; fatal?: boolean; error?: string }

/** Claim, send, record. Safe to call again for the same (subscriber, kind, ref): it returns "skipped". */
export async function sendOnce(
  db: Db,
  o: { subscriberId: number; kind: string; ref: string; mail: OutMail },
): Promise<SendOnceResult> {
  const id = await claim(db, o.subscriberId, o.kind, o.ref);
  if (id == null) return { status: "skipped" };
  try {
    const messageId = await sendMail(o.mail);
    await markSent(db, id, messageId);
    return { status: "sent" };
  } catch (e) {
    await release(db, id);
    const fatal = e instanceof BrevoError && e.fatal;
    return { status: "failed", fatal, error: String(e).slice(0, 300) };
  }
}
