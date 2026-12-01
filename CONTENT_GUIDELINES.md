# Writing guide for London Travel Geek

Every page on the site follows these, whoever writes it: Claude, a Sonnet agent or Rob. The guide grows as we go: when Rob gives a new writing rule, it goes in here. `CLAUDE.md` loads this file into every Claude session and agent working in the repo. Rules for one kind of page live in its skill: `.claude/skills/consensus-guide` for "Best X in London" guides and `.claude/skills/walking-route` for walks. If a skill disagrees with this file, this file wins and the skill gets fixed.

## Voice

- Don't waffle. In-depth analysis is good, but every sentence has to be on point. If the reader wouldn't miss a sentence, cut it.
- Give the rule the reader has to follow, not the reasoning or law behind it. "You can drink in your seat: 18+, photo ID, four drinks at a time", not the 1985 Act and the 2005 designation order that explain why. The same goes for how a system works (why a game runs long, how a sale was staged): say what it means for the reader in one line.
- Use a short bulleted list for a set of rules or conditions, not a paragraph that walks through them.
- Factual and engaging. The facts are the interesting part; superlatives are what people write when they have not found any.
- British English: colour, neighbourhood, queue, optimise.
- Write plain sentences, not slogans. A lead sentence states the fact the way a person would say it: "Many shops start their Black Friday sales earlier in November", not "The sales do not wait for the Friday". No personified, punchy or riddle-like openers.
- Concrete beats evaluative. Describe the thing and let the reader conclude: "served inside a working car dealership on the Great North Road", not "exactly as strange as it sounds".
- Never write a superlative you cannot source. If a place is the most cited, print the number. If it won something, name the award and the year.
- Explain jargon or cut it. Describe a style rather than only naming it: "a Detroit square with the cheese burnt crisp against the pan", not just "Detroit".
- Trim padding on every pass, meaning adjectives doing a fact's job. Never cut facts to hit a length.
- No section opens by apologising for the layout ("X, Y and Z are above; these are the rest").
- Words to avoid in our own voice: "corpus" (say "the sources"), "hidden gem", "best-kept secret", "must-visit", "a real treat". Quoting a source or a reader's search is fine.

## Never on a page

- What the research could not reach, such as "The known weakness in this topic". Gaps go in `knownGaps` in `data/topics/<topic>.json`.
- A note that the guide used to be wrong, such as "this guide previously placed Oriole in Smithfield". Fix the fact in place; the history lives in git. Warning readers that other sources repeat a wrong fact is fine, as long as the page never says it was one of them.
- A gap in our own research, such as "its site would not return prices to us". State the fact or leave the subject out, and ask Rob for what is missing.
- That a website is down, unreachable, parked or lapsed, or that a page returns an error. If the place is open, say nothing about its website. If it has closed, say it has closed.
- A website as the evidence that a business has gone. Not "its domain now redirects to a charity", not "its own site now reads as an archive", not "its homepage records administration on 1 April 2026", and not an inventory of what a defunct company's site still wrongly advertises. Establish that the business has gone and write the plain sentence — it has closed, it ceased trading, it went into administration on that date — or leave it out. A dead or stale website is not proof of anything, and a reader who is told about the domain learns nothing they can use.
- Google, or any listing, as the source of a closure ("Google shows it as permanently closed"). Treat a place a listing marks closed, even temporarily, as closed: leave it out, or say plainly that it has closed when readers need to know.
- How we checked: automated checks, blocked sites, pages that would not load for us.
- The state of somebody's website. Not a bot check or a captcha, not placeholder or unedited developer text, not a figure that did not render, a tab that did not open or a page stuck loading. It reads as a machine complaining about the web rather than a writer telling a reader something. When a number is missing for any of these reasons, the line is that it **is not published** — and if the reader needs it, ask Rob rather than explaining the absence.
- When somebody else's page was last edited, such as "its club access table, last edited 21 August 2026". A page's edit date is plumbing, not provenance: state the fact and let our own `updatedAt` and `reviewBy` carry the currency. Two things this does not cover, because there the age is the point: how stale a rival list is ("Time Out's list is dated 2022, and four of its top ten have closed"), and when an authority last issued something readers act on, such as a government travel advisory or a council's parking tariff.
- Working notes such as "needs verifying", "unconfirmed" or "confirm before publishing". Verify the fact or ask Rob, and leave it off the page until then. This covers the sheet columns that print on cards too (Why Go, Operational Summary), not just article prose.
- A standalone sources, research, references or further-reading section. Where a link helps the reader act on a claim, put it in the paragraph, table or callout.
- A numeric score per venue.
- The 📊 evidence callout on a page that ranks nothing (no "Cited by" lines). Use one italic freshness line instead.
- Claims about what an area lacks, or counts of its hotels, based on our Google Sheet. The Sheet is what we can link, not what exists.
- A relative date. Anything that is only true on the day it was written goes stale: "this Saturday", "this weekend", "next week", "tomorrow", "tonight", "this month", "next month", "this year", "next year", "last year", "this summer/autumn/winter/spring", "this Christmas", "later this year", "coming soon", "recently", "currently", "at the moment", "right now", "now open". Name the date ("Saturday 11 October 2026", "from 28 November 2026", "the 2025 prices") or state the standing fact ("on Saturdays"); if a present-tense clause is simply true, drop the "currently". `scripts/check-page-wording.mjs` fails the build on these in article prose; its short allowlist covers venue and show names, and standing phrases such as "the last week of October", "open today" as an opening-hours rule and the historical "Today it houses...". Generated components that compute "this week" from data are exempt.
- Numbers that go stale where nobody re-checks them, such as a source count in the H1 or "the six hotels". This covers the site's own furniture too: a landing page or a nav that says "26 area guides" or "all 122 guides" is wrong the day a guide is added. Count it from the content collection at build time, or print no number at all.

## Facts

- Check the database first. Every place on a page (restaurant, pub, café, hotel, attraction, museum, venue) is looked up in the `places` table before anything else: address, postcode, status, price band, website, branches. It holds about 69,000 London places, so a place missing from it is probably new: only then go to the internet. Menus, hours, prices and booking still come from the operator's own site. A conflict between the two (the database says open, the site lists no locations) is a question for Rob, not a guess either way. Connect with `scripts/db/lib.mjs`, run from the main checkout, where `work/.env` and `work/node_modules` live.
- Never infer a fact from a name. Read the operator's own page.
- A supplied photo is evidence about the venue. If it contradicts the copy, check the operator and fix the copy.
- Give every time-bound claim its date and set `reviewBy` in the frontmatter. `npm run audit:dates` finds claims that have lapsed.
- A ranked guide records `lastFullCheck` in its frontmatter: the day every venue on it was checked against its own site (open, hours, prices, booking, branches). Set it only after a full check, never for a source pass or a single fix. Full checks are due every 6 months by default. Only the main food guides (pizza, burgers, steak, Sunday roast and the like) carry `fullCheckMonths: 3`; hotel guides and others that change slowly, such as dinner and a show, carry `fullCheckMonths: 12`. `node scripts/audit-full-checks.mjs --due` lists what is overdue.
- A line that should vanish on a date, such as an offer ending, ends with `{until=YYYY-MM-DD}` (the last day it shows). It comes off the page the next day without a rebuild. Mark its heading line too if the heading would be left empty.
- The italic facts strip under a restaurant heading used to be written from the Sheet by `scripts/sync-article-facts.mjs`; that sync is retired (the Sheet is stale), so never run it. Correct a strip by hand, and only from the operator's own site.
- When checking one page turns up a mistake on another, fix both.
- A substantive edit (facts, entries, prices, dates, new sections) sets `updatedAt` to that day; cards and headers show it as "Updated". Photo, caption and wording tidies don't. Never move `publishedAt` earlier than the day the page first existed.

## Structure

- The Short Version box comes first. A reader from Google wants the answer, not the working.
- On a page that helps a reader choose (a ranked "best of" guide, where to stay, any comparison of places, areas or options), the Short Version is a short bulleted list, one line per need: a bold label ("The classic:", "The fry-up:", "Any hour:", "On a budget:"), the place in bold, what it is, and the one fact that decides a visit (booking, hours, queue, price). Five or six lines, each built from facts already on the page; "most cited" only with the number. Somewhere good but unremarkable, like a chain, belongs further down the page, not in the box. A page about one thing (an attraction, a walk, a how-to) keeps a prose Short Version of two or three facts.
- `seoTitle` is 55 characters or fewer with the search phrase first; the build enforces it. The H1 can be longer and different.
- Leave a `seoTitle` and description alone for at least eight weeks after changing them, so the change can be measured. Check `git log` first. Correcting a fact in one, such as a price or a year, is fine.
- One page per search intent. Two pages must not chase the same phrase.
- Every list entry names what to order or see, says what the place is like to be in, and gives one thing that decides a visit: booking, queue, hours, price or cash only.
- Every venue a list recommends gets the same shape as the others: its own heading and facts line. A venue written up as a bold-led paragraph tucked under another entry, or as the lone paragraph of a section, reads as a stray note. Only a short table of several minor options (comedy with dinner, Sunday jazz) may skip headings. Before handing a page over, scan it for paragraphs that open with a bold venue name.
- Point to each related guide once. A closing list of onward links replaces a section of pointer paragraphs to the same pages, never sits beside one; put the one useful fact about each page in its list line.
- A venue with a deal in the database gets a Deal box under its heading at build, and the box drops off when the deal ends. Don't restate that deal in the entry's prose; keep only what the box leaves out (exclusions, an add-on price, which branches). `node scripts/check-deal-duplicates.mjs` finds repeats.
- A callout heading ends with a full stop, or it runs into the first sentence.
- Warning callouts carry the one thing that ruins a trip, such as closed Mondays, not an opening-times table.
- In a table the long prose column goes last, or it renders one character wide on mobile.
- Walks link onward to the walks that start near where they end, in both directions.
- On a tour or day trip guide, the tours come early. The Short Version says a reader can book a tour instead and what it saves them, and a short tour section follows the first practical section, with a GetYourGuide availability widget. The independent information stays; it just doesn't come first.

## Links and booking

- Check every link before shipping it. A dead booking link is worse than a dead article link.
- "Book" means the link lands on the booking screen. Call a homepage the venue's site, strip dates from booking URLs, and never put a booking link on a venue that takes no bookings.
- Hotels link to Hotels.com through the affiliate when Hotels.com sells them: `[name](hotel:slug)` for a hotel in the Hotels sheet, `[name](hotelscom:<id>)` with the ho-id from its Hotels.com URL for one that isn't. A hotel Hotels.com doesn't sell links to Booking.com (through CJ) when Booking.com sells it, and to its own website only when neither does. Never show both, and never link a hotel to any other booking site.
- `hotel:slug` only reaches Hotels.com if that row carries a Hotels.com URL. Without one it quietly falls back to the hotel's own website, which is how nine of the eleven hotels in the Bloomsbury guide came to link past the affiliate. Find the missing URL with `scripts/resolve-hotels-com-urls.mjs` and record it in `data/hotels-com-urls.json`, or, for a hotel Hotels.com doesn't sell, put its Booking.com property page (no query string) in `data/booking-com-urls.json` by hotel slug, then re-run `node scripts/export-hotels.mjs`. `npm run build` fails on a hotel we could sell that links to its own front door, and on any link to another booking site.
- The link text says where the link lands. A link that ends up on Hotels.com reads "Hotels.com", one that ends up on Booking.com reads "Booking.com", never the hotel's own domain.
- Other affiliate links: partners as `partner:key`, GetYourGuide with `partner_id=WWP7I0R` and `rel="sponsored nofollow noopener"`.
- Never copy a link from the GetYourGuide connector as it comes: it carries someone else's `partner_id=F71L4IS`. Take the tour id or path and build the link with `WWP7I0R`. `scripts/check-gyg-partner.mjs` fails the build on any other partner id.
- A new guide is linked both ways before it's finished: it links to the guides a reader would want next, and every related guide, hub and planning page links to it. Being linked from one page isn't enough. Check the site's own pages as well as articles: `src/pages` (/stay/, /guides/, /free/, the homepage) and the nav in `src/sites/london.ts`. A page that lists a family of guides should pick up a new one automatically; if it doesn't, make it. For a stay guide that means `best-areas-to-stay-in-london`, its area guide (both ways) and the neighbouring areas' guides; for a food guide, `eat-in-london-guide`; for a day trip, `day-trips-from-london`. `node scripts/audit-links.mjs` and `node scripts/check-hub-links.mjs` must pass; the build runs the second.

## Photos

- Heroes are landscape, at least 1.3:1; the build enforces it. Portrait shots go in the body.
- A photo promoted to hero also stays beside its entry in the list.
- Every placed photo is checked by eye against its caption before it ships.
- Every new page ships with photos. A listicle needs many: one per entry where possible. An information page (a travel guide, a how-to) needs fewer, about two or three spread through the sections, plus the hero.
- Source photos free first: Rob's own library (`Pictures\London Travel Geek`), photos already on the site, Wikimedia Commons and other openly licensed sources. Only if none of those has a good one, ask Rob before using the Google Places API, every time, saying how many photos and for which venues, even when the monthly free allowance would cover it.
- A photo caption is a very brief synopsis, a few words naming the place, dish or room ("The carne cruda.", "A room at The Langham."), or no caption at all. It never describes literally what the photo shows: no dates, no "in a previous year", no inventory of what is in the frame; the alt text does that. Photo credits stay, word for word. If an old photo would mislead, leave it out.
