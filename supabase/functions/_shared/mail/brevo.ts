// Sends one email through Brevo's transactional API, with the List-Unsubscribe headers. Used by the mailer
// function; the newsletter function keeps its own copy of the same call.
//
// Secrets: BREVO_API_KEY (required), SENDER_EMAIL, SENDER_NAME. SUPABASE_URL is provided by Supabase.
// The unsubscribe link goes to the newsletter function, which opens the site page with the button; a GET never
// unsubscribes, and Brevo's one-click POST goes straight to the function (RFC 8058).

const env = (k: string): string | undefined => (globalThis as any).Deno?.env?.get?.(k);

// Tolerates a secret pasted with spaces, quotes or a display name; events@ is the verified sender.
export const SENDER: string =
  ((env("SENDER_EMAIL") ?? "").match(/[^\s<>"'@]+@[^\s<>"'@]+\.[a-z]{2,}/i)?.[0]) ?? "events@londontravelgeek.co.uk";
export const SENDER_NAME: string = env("SENDER_NAME") ?? "London Travel Geek";

/** The function URL of the newsletter function (confirm, unsubscribe). */
export const newsletterFn = () => `${env("SUPABASE_URL")}/functions/v1/newsletter`;
export const unsubscribeUrlFor = (token: string) => `${newsletterFn()}/unsubscribe?t=${token}`;

export class BrevoError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
  /** True when stopping the whole run is right: bad key, or the daily quota is used up. */
  get fatal() { return this.status === 401 || this.status === 403 || this.status === 429; }
}

export interface OutMail {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
  tags: string[];            // [kind]; Brevo reports opens and clicks per tag
}

/** Sends one email. Throws BrevoError on failure; returns Brevo's messageId. */
export async function sendMail(m: OutMail): Promise<string | null> {
  const key = env("BREVO_API_KEY");
  if (!key) throw new BrevoError(401, "BREVO_API_KEY is not set");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: SENDER, name: SENDER_NAME },
      to: [{ email: m.to }],
      subject: m.subject,
      htmlContent: m.html,
      textContent: m.text,
      headers: { "List-Unsubscribe": `<${m.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      tags: m.tags,
    }),
  });
  const body = await r.text();
  if (!r.ok) throw new BrevoError(r.status, `Brevo ${r.status}: ${body.slice(0, 300)}`);
  try { return JSON.parse(body).messageId ?? null; } catch { return null; }
}
