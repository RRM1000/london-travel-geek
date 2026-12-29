// Ticketmaster UK affiliate links, through Impact (approved October 2026).
//
// THE AFFILIATE ADDRESS NEVER GOES IN THE PAGE. Bots read addresses out of the
// HTML and open them whatever the rel says: from October to December 2026 Impact
// counted 5,467 Ticketmaster clicks where Analytics saw about 83. So a page
// carries the plain Ticketmaster address, and public/partner-links.js swaps in
// the tracked one while a reader's own click is being handled.
//
// Plain JavaScript with no Node imports, because it runs in three places: the
// remark plugins (article prose and venue cards), the What's On list rendered at
// build time, and the same list re-rendered in the browser when a reader filters it.

/**
 * What a ticketmaster.co.uk link needs on the page, or undefined for anything else:
 * the plain address, and the page name that becomes subId2 in Impact's reports.
 *
 * Host-checked, not string-matched, for the reason given in skiddleUrl: a loose
 * pattern accepts ticketmaster.co.uk.example.net. Only the UK sites: the UK
 * programme pays on UK sales, and ticketmaster.com is a different brand.
 */
export function ticketmasterLink(destination, page) {
  let u;
  try { u = new URL(String(destination)); } catch { return undefined; }
  const host = u.hostname.toLowerCase();
  // Exact host or a true subdomain: Ticketmaster sells theatre and attractions on
  // theatre. and attractions.ticketmaster.co.uk (Faulty Towers is on theatre.).
  if (host !== "ticketmaster.co.uk" && !host.endsWith(".ticketmaster.co.uk")) return undefined;
  return { url: u.toString(), page: String(page ?? "").slice(0, 100) };
}
