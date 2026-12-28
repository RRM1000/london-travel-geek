// The one email a saved list sends. It holds the count and never the names saved: the address is typed by
// whoever fills in the form, so nothing they wrote may travel in our email.
import { button, frame } from "../_shared/mail/brand.ts";

export function listEmail(link: string, count: number) {
  const places = count === 1 ? "The one thing you saved is" : `The ${count} things you saved are`;
  const html = frame({
    title: "Your London list",
    preheader: "Open it on your phone, laptop or anywhere else.",
    body: `<p style="margin:0 0 16px;font-size:17px;">${places} ready. Open this link on each phone or computer you use, and what you save on one shows on the others.</p>`
      + button(link, "Open my list")
      + `<p style="margin:0 0 14px;">Keep this email: the link is how you get back in, and there is no password. Anyone who has it can change your list, so to show friends, use Share on the list page instead.</p>`
      + `<p style="margin:0;font-size:14px;color:#5a6a7d;">This is a one-off email and doesn't sign you up to anything. If you didn't ask for it, ignore it. You can delete the list and your email address from the list page.</p>`,
  });
  const text = `Your London list

${places} ready. Open this link on each phone or computer you use:
${link}

Keep this email: the link is how you get back in, and there is no password. Anyone who has it can change your list.

This is a one-off email and doesn't sign you up to anything. If you didn't ask for it, ignore it.
`;
  return { subject: "Your London list", html, text };
}
