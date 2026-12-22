# Venue cards and booking boxes

Two fenced blocks in an article become panels when the site is built (`src/lib/remark-venue-cards.mjs`).
Live examples: `best-sunday-roast-london.md` (15 cards) and `harry-potter-studio-tour.md` (a booking box).

## Venue card

Goes under a venue's heading, on its own, **directly after the italic facts line** if there is one
(leave that line in the markdown exactly as it is: the build moves its awards and "Cited by" count
to the top of the card and hides the line). If there is no facts line, it goes directly under the heading.

    ```venue-card
    What to order: Rib of beef, the only roast
    Price: £33
    Opening times: 12pm to 4pm
    Children: Not in the ground-floor pub at weekends
    Nearest station: Piccadilly Circus
    Booking: hard | Tables released Thursdays at 10.30am, three weeks ahead
    Button: Visit the pub's site | https://www.devonshiresoho.co.uk/
    ```

- **Every fact comes from the page as it stands.** Never add a price, time, station or link from memory
  or from the web. If the page doesn't say, leave the line out. `check-cards.mjs` fails on any number
  or link the page did not already carry.
- **Pick the three to six facts that decide a visit to this kind of place**, and use the same labels in the
  same order down the whole page. Leave a label out where a venue has no answer; don't write "n/a".
  - Restaurants, cafes, bakeries: What to order, Price, Opening times, Good for or one deciding fact (cash only, step-free, dogs, vegetarian), Where.
  - Bars and pubs: What to drink, Price, Opening times, the atmosphere or dress code, Where.
  - Attractions, museums, galleries: Don't miss, Price, Opening times, How long, Where.
  - Activities and shows: What it is, Price, How long, Ages or group size, Where.
  - Free places (parks, streets, blossom): Best time, How long, Where. No Booking line unless it matters.
- **Values are short**: two to eight words, no full stop, starting with a capital. A card is scanned, not read.
- `Where` or `Nearest station` whenever the page has a place. "Where: Peckham Road, SE5 · Peckham Rye station" is fine.
- `Booking: <level> | <note>`. Levels: `walk-in` (walk-ins welcome), `easy`, `ahead` (book ahead), `hard`,
  `none` (no booking needed), `nobookings` (no bookings taken), `ticket` (ticket needed), `free` (free entry).
  Use only the level the page supports. The note says how far ahead, or the rule that catches people. The note is optional.
- `Button: <text> | <url>`. Reuse a link already on the page for that venue. "Book a table" or "Book tickets"
  only when the link lands on a booking page; otherwise "Visit the website" (or "Visit the pub's site").
  Where the page has no link, use the one in the database (`places.booking_url`, then `website`), but load it first and
  make sure it opens this venue and this branch. No button if neither does. Never a booking button for a venue that takes no bookings.
  Never put a `hotel:`, `partner:` or affiliate link in a card.

## Then cut the repeats

The card replaces words; it doesn't add to them. After adding it, take out of the entry's text whatever the
card now says: the price, the hours, the booking line, the "**Book:** …" or "**The venue's site:** …" line.
Keep everything else, including every fact the card does not hold. Tidy the sentence that's left so it
reads naturally. Don't rewrite anything else, and never touch titles, descriptions, the Short Version,
photos, captions, tables, maps, widgets, FAQs or the facts line. Follow `CONTENT_GUIDELINES.md`.

## Booking box

Goes on tour, day trip and ticket guides, after the Short Version box and before the next heading.

    ```book-box
    Title: Ways to book the Studio Tour
    Option: Entry and coach | Coach from Victoria | From £92 | Ticket and return coach. About four hours inside. | Check dates | 52391
    Option: Cheapest | Ticket direct, and the train | £72.90 | £58.50 ticket, two £7.20 trains, free shuttle. | See how it works | #what-it-costs
    Note: Prices are for one adult in December 2026.
    ```

- Two to four options. Lead with the one most readers should book, then a clearly different second choice
  (private, small group, longer, with a second stop), then the do-it-yourself way if the page gives one.
- An option is `Badge | Name | Price | What you get | Button text | target`. The target is a GetYourGuide
  number already on the page, a heading on the page (`#its-id`), an internal link, or the venue's own https link already on the page.
- Badge: two to four words that say who it's for: "Cheapest", "Small group", "Door to door", "Two sights in a day".
  Never "Best" or "Most popular" unless the page gives the evidence.
- Say what is not included when it matters: entry tickets extra, no refunds, no transport.
- The honest answer stays. If doing it yourself is cheaper, the box says so.
- The note gives the month the prices were checked, taken from the page.
- If the paragraph directly under the box now repeats it, trim the repeat.

A facts line that ends in a GetYourGuide link (`*£47 · 5 hours · 4.8 from 896 reviews · <a …>*`) becomes a card
by itself. Don't add a block to those.

## Before you commit

    node scripts/check-cards.mjs <slug> [<slug> ...]
    node scripts/check-page-wording.mjs
