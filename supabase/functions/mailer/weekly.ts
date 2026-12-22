// Phase 6: the two weekly editions, each reviewed by Rob before it goes out.
//
//   /weekly-draft?kind=weekend|on-sale[&date=YYYY-MM-DD][&atLondon=7][&force=1][&dry=1]
//        Builds the edition, stores it in newsletter_editions as a draft, and emails one preview to EDITOR_EMAIL
//        (default events@londontravelgeek.co.uk) with an "Approve and send" link to /newsletter/approve/?t=. Run by
//        cron: weekend on Thursday 07:00 London, on-sale on Monday 07:00 London. A second call for the same week
//        does nothing unless force=1 (which rebuilds a draft and sends the preview again). dry=1 returns the
//        edition without storing or sending anything.
//   /weekly-approve?t=<token>
//        GET returns the draft for the approve page. POST {intro} saves the intro, approves the edition (once:
//        only a draft can be approved) and starts the first batch of sends. Public: the token is the secret, and
//        the browser calls it through the mailer-approve function.
//   /weekly-autoapprove?kind=weekend[&atLondon=9][&dry=1]
//        Approves and starts sending a previewed draft that nobody approved by its day: the weekend edition at
//        09:00 London on its Friday (Rob, 19 Dec 2026). Run by cron.
//   /weekly-send[?kind=][&atLondon=9][&dry=1]
//        Sends every approved edition to the confirmed subscribers on that list, in each reader's section order,
//        at most RUN_CAP (250) emails a run and never past Brevo's 300 a day. Run daily by cron; what is left goes
//        out on the next run. When everyone has had it the edition becomes `sent`.
//
// The email_sends guard (kind = weekend | on-sale, ref = the edition's week_of) means nobody gets an edition twice.
import type { Route } from "./ctx.ts";
import { addGuides, addPhotos, buildOnSale, buildWeekend, londonToday, recentGuideUrls, type Edition, type FeedGuide } from "./weekly-content.ts";
import { buildDeals, buildGuides } from "./monthly-content.ts";
import { renderEdition, type StoredEdition } from "./weekly-render.ts";
import { londonHour } from "../_shared/mail/dates.ts";
import { SITE, button, esc, p } from "../_shared/mail/layout.ts";
import { sendMail, unsubscribeUrlFor } from "../_shared/mail/brevo.ts";
import { runBudget, sendOnce } from "../_shared/mail/log.ts";

const KINDS = ["weekend", "on-sale", "deals", "new-guides"] as const;
type Kind = (typeof KINDS)[number];
const isKind = (k: unknown): k is Kind => (KINDS as readonly string[]).includes(String(k));
const TOKEN = /^[a-f0-9]{64}$/;
const editorEmail = () => (Deno.env.get("EDITOR_EMAIL") ?? "").trim() || "events@londontravelgeek.co.uk";
const CONCURRENCY = 5;
/** Kinds that go out by themselves if nobody approves them by the morning of their week_of. */
const AUTO_SEND: Partial<Record<Kind, string>> = { weekend: "If you do nothing, it goes out by itself at 9am on Friday." };

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** Cron fires at two UTC hours so it lands on the London hour in both GMT and BST; this keeps only the right one. */
const wrongHour = (url: URL) => {
  const want = url.searchParams.get("atLondon");
  return want !== null && londonHour() !== Number(want);
};

async function recipients(db: Row, kind: Kind): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("subscribers").select("id,email,interests,unsubscribe_token")
      .eq("status", "confirmed").contains("lists", [kind]).order("id").range(from, from + 999);
    if (error) throw new Error(`subscribers: ${error.message}`);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) return out;
  }
}

async function alreadySent(db: Row, kind: Kind, ref: string): Promise<Set<number>> {
  const ids = new Set<number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("email_sends").select("subscriber_id").eq("kind", kind).eq("ref", ref).order("id").range(from, from + 999);
    if (error) throw new Error(`email_sends: ${error.message}`);
    for (const r of data ?? []) ids.add(r.subscriber_id);
    if ((data?.length ?? 0) < 1000) return ids;
  }
}

// ---------------------------------------------------------------- draft
const draft: Route = {
  handler: async ({ url, db, query, json }) => {
    const kind = url.searchParams.get("kind");
    if (!isKind(kind)) return json({ ok: false, error: "kind must be weekend, on-sale, deals or new-guides" }, 400);
    if (wrongHour(url)) return json({ ok: true, skipped: "not the London hour" });
    const force = url.searchParams.get("force") === "1";
    const dry = url.searchParams.get("dry") === "1";
    const date = url.searchParams.get("date");
    const today = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : londonToday();

    let ed: Edition;
    if (kind === "weekend") ed = await buildWeekend(query, today);
    else if (kind === "deals") ed = await buildDeals(query, today);
    else if (kind === "new-guides") ed = await buildGuides(query, today);
    else ed = await buildOnSale((u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); }), today);
    // Our own guides, with photos, from the site. If the feed can't be read the edition goes out without them.
    const feed: FeedGuide[] = await fetch(`${SITE}/mail/guides.json`).then((r) => (r.ok ? r.json() : { guides: [] })).then((j) => j.guides ?? []).catch(() => []);
    ed = kind === "new-guides" ? addPhotos(ed, feed) : addGuides(ed, feed, today, await recentGuideUrls(query, kind, ed.weekOf));
    if (dry) return json({ ok: true, dry: true, edition: ed });

    const { data: existing } = await db.from("newsletter_editions").select("*").eq("kind", kind).eq("week_of", ed.weekOf).maybeSingle();
    let row = existing as Row | null;
    if (row && !force) return json({ ok: true, already: true, status: row.status, weekOf: ed.weekOf });
    if (row && row.status !== "draft") return json({ ok: false, error: `already ${row.status}` }, 409);

    const fields = { subject: ed.subject, intro: ed.intro, sections: ed.sections };
    if (row) {
      const { data, error } = await db.from("newsletter_editions").update({ ...fields, preview_sent_at: null }).eq("id", row.id).eq("status", "draft").select("*").single();
      if (error) throw new Error(error.message);
      row = data;
    } else {
      const { data, error } = await db.from("newsletter_editions").insert({ kind, week_of: ed.weekOf, ...fields }).select("*").single();
      if (error) throw new Error(error.message);
      row = data;
    }

    if (!ed.sections.some((s) => s.items.length)) {
      // Nothing to say this week: keep the draft, but don't ask the editor to approve an empty email.
      return json({ ok: true, empty: true, weekOf: ed.weekOf });
    }
    const { count } = await db.from("subscribers").select("id", { count: "exact", head: true }).eq("status", "confirmed").contains("lists", [kind]);
    const approveUrl = `${SITE}/newsletter/approve/?t=${row!.approve_token}`;
    const mail = renderEdition(row as unknown as StoredEdition, {
      unsubscribeUrl: `${SITE}/newsletter/unsubscribe/`,
      banner: {
        heading: "Draft for your review.",
        html: p(`This goes to ${count ?? 0} confirmed ${count === 1 ? "subscriber" : "subscribers"} on the ${esc(kind)} list. Open the link to edit the intro, then approve it. ${AUTO_SEND[kind] ?? "Nothing is sent until you do."} `) +
          button(approveUrl, "Approve and send"),
        text: `This goes to ${count ?? 0} confirmed subscribers on the ${kind} list. Open the link to edit the intro, then approve it. ${AUTO_SEND[kind] ?? "Nothing is sent until you do."}\nApprove and send: ${approveUrl}`,
      },
    });
    await sendMail({ to: editorEmail(), subject: `[Review] ${mail.subject}`, html: mail.html, text: mail.text, unsubscribeUrl: `${SITE}/newsletter/unsubscribe/`, tags: [`${kind}-preview`] });
    await db.from("newsletter_editions").update({ preview_sent_at: new Date().toISOString() }).eq("id", row!.id);
    return json({ ok: true, weekOf: ed.weekOf, previewTo: editorEmail(), recipients: count ?? 0 });
  },
};

// ---------------------------------------------------------------- send
/** Sends the next batch of one approved edition. Returns what happened. */
export async function sendBatch(db: Row, edition: Row, dry = false) {
  const kind = edition.kind as Kind, ref = String(edition.week_of).slice(0, 10);
  const all = await recipients(db, kind);
  const done = await alreadySent(db, kind, ref);
  const todo = all.filter((r) => !done.has(r.id));
  if (dry) return { kind, weekOf: ref, recipients: all.length, alreadySent: all.length - todo.length, remaining: todo.length, wouldSend: Math.min(todo.length, await runBudget(db)) };

  const budget = await runBudget(db);
  const batch = todo.slice(0, budget);
  let sent = 0, skipped = 0, failed = 0, stop = false;
  for (let i = 0; i < batch.length && !stop; i += CONCURRENCY) {
    const results = await Promise.all(batch.slice(i, i + CONCURRENCY).map((r) => {
      const mail = renderEdition(edition as StoredEdition, { interests: r.interests ?? [], unsubscribeUrl: unsubscribeUrlFor(r.unsubscribe_token) });
      return sendOnce(db, { subscriberId: r.id, kind, ref, mail: { to: r.email, subject: mail.subject, html: mail.html, text: mail.text, unsubscribeUrl: unsubscribeUrlFor(r.unsubscribe_token), tags: [kind] } });
    }));
    for (const x of results) {
      if (x.status === "sent") sent++; else if (x.status === "skipped") skipped++; else { failed++; if (x.fatal) stop = true; }
    }
  }
  const remaining = todo.length - sent - skipped;
  if (remaining <= 0 && !failed) {
    await db.from("newsletter_editions").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", edition.id).eq("status", "approved");
  }
  return { kind, weekOf: ref, recipients: all.length, sent, skipped, failed, remaining: Math.max(0, remaining), stoppedEarly: stop };
}

const send: Route = {
  handler: async ({ url, db, json }) => {
    if (wrongHour(url)) return json({ ok: true, skipped: "not the London hour" });
    const kind = url.searchParams.get("kind");
    const dry = url.searchParams.get("dry") === "1";
    let q = db.from("newsletter_editions").select("*").eq("status", "approved").order("week_of");
    if (isKind(kind)) q = q.eq("kind", kind);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const out = [];
    for (const ed of data ?? []) out.push(await sendBatch(db, ed, dry));
    return json({ ok: true, editions: out });
  },
};

// ---------------------------------------------------------------- approve
// deno-lint-ignore no-explicit-any
const waitUntil = (pr: Promise<unknown>) => { const r = (globalThis as any).EdgeRuntime; if (r?.waitUntil) r.waitUntil(pr); else pr.catch(() => {}); };

const approve: Route = {
  public: true,
  handler: async ({ req, url, db, json }) => {
    const t = url.searchParams.get("t") ?? "";
    if (!TOKEN.test(t)) return json({ ok: false, error: "not found" }, 404);
    const { data: ed } = await db.from("newsletter_editions").select("*").eq("approve_token", t).maybeSingle();
    if (!ed) return json({ ok: false, error: "not found" }, 404);

    if (req.method === "GET") {
      const { count } = await db.from("subscribers").select("id", { count: "exact", head: true }).eq("status", "confirmed").contains("lists", [ed.kind]);
      return json({ ok: true, kind: ed.kind, weekOf: ed.week_of, subject: ed.subject, intro: ed.intro, status: ed.status, recipients: count ?? 0 });
    }
    if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

    let body: Row = {};
    try { body = await req.json(); } catch { /* a POST with no body approves the intro as it is */ }
    const intro = typeof body.intro === "string" ? body.intro.replace(/\s+/g, " ").trim().slice(0, 1500) : ed.intro;
    if (!intro) return json({ ok: false, error: "intro" }, 400);

    // Only a draft can be approved, so a token works once. The update is the lock: if two requests race, one gets no row.
    const { data: won } = await db.from("newsletter_editions")
      .update({ intro, status: "approved", approved_at: new Date().toISOString() })
      .eq("id", ed.id).eq("status", "draft").select("*").maybeSingle();
    if (!won) return json({ ok: false, error: "used", status: ed.status }, 409);

    waitUntil(sendBatch(db, won).catch((e) => console.error("weekly first batch", String(e))));
    return json({ ok: true, status: "approved" });
  },
};

// ---------------------------------------------------------------- auto-approve
const autoApprove: Route = {
  handler: async ({ url, db, json }) => {
    if (wrongHour(url)) return json({ ok: true, skipped: "not the London hour" });
    const kind = url.searchParams.get("kind");
    if (!isKind(kind) || !AUTO_SEND[kind]) return json({ ok: false, error: "kind does not auto-send" }, 400);
    const dry = url.searchParams.get("dry") === "1";
    const today = londonToday();
    const { data: ed } = await db.from("newsletter_editions").select("*").eq("kind", kind).eq("week_of", today)
      .eq("status", "draft").not("preview_sent_at", "is", null).maybeSingle();
    if (!ed) return json({ ok: true, nothing: true, weekOf: today });
    if (dry) return json({ ok: true, dry: true, wouldApprove: ed.subject });
    const { data: won } = await db.from("newsletter_editions")
      .update({ status: "approved", approved_at: new Date().toISOString() })
      .eq("id", ed.id).eq("status", "draft").select("*").maybeSingle();
    if (!won) return json({ ok: true, nothing: true, weekOf: today });
    return json({ ok: true, autoApproved: won.subject, batch: await sendBatch(db, won) });
  },
};

export const routes: Record<string, Route> = {
  "/weekly-draft": draft,
  "/weekly-approve": approve,
  "/weekly-send": send,
  "/weekly-autoapprove": autoApprove,
};
