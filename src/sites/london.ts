import type { SiteConfig } from "./types";

export const londonSite: SiteConfig = {
  id: "london",
  theme: "editorial",
  name: "London Travel Geek",
  shortName: "LTG",
  description:
    "Practical, carefully researched London travel guides for getting around, exploring top neighbourhoods and making more of every day.",
  accentLabel: "The No-Fluff Travel Handbook",
  // EIGHT primary links per panel, no more and no fewer, with the eighth being
  // the "All <section>" link. The links render as a two-column grid, so eight
  // is two columns of four - which is the height of the panel image beside
  // them. Nine made one column four deep and the other five, and every panel a
  // different height from the last. Nothing is lost by trimming: the section's
  // topic page lists everything, and that is what the eighth link is for.
  navigation: [
    {
      label: "Eat & Drink",
      href: "/topics/food-and-drink/",
      description: "Where to actually eat, researched list by list.",
      imageKey: "eat",
      // Eight, not the twelve this used to carry. The cuisine list could never
      // be complete anyway - the last link does that job. What stays: the hub,
      // the five consensus-researched guides with the most searched-for
      // subjects, and the budget page.
      children: [
        { label: "Where to eat in London", href: "/articles/eat-in-london-guide/" },
        { label: "New openings", href: "/articles/new-restaurants-london/" },
        { label: "Best Indian restaurants", href: "/articles/best-indian-restaurants-london/" },
        { label: "Best pizza", href: "/articles/best-pizza-london/" },
        { label: "Best fish and chips", href: "/articles/best-fish-and-chips-london/" },
        { label: "Best Sunday roasts", href: "/articles/best-sunday-roast-london/" },
        { label: "Best afternoon tea", href: "/articles/best-afternoon-tea-london/" },
        { label: "Best street food", href: "/articles/best-street-food-london/" },
        { label: "All food & drink guides", href: "/topics/food-and-drink/" },
      ],
      // The money pages. Every panel now carries a third column (see the
      // three-column rule in SiteHeader), and this is the strand the eight
      // above cannot hold: the reader who has already chosen where to eat and
      // wants to pay less for it. Four, like every rail.
      secondary: {
        title: "Deals",
        children: [
          // The hub first; discount cards dropped off (the hub links to them).
          { label: "All food deals", href: "/articles/food-deals-london/" },
          { label: "Set lunch & pre-theatre deals", href: "/articles/restaurant-deals-london/" },
          { label: "Happy hours", href: "/articles/happy-hour-london/" },
          { label: "Kids eat free", href: "/articles/kids-eat-free-london/" },
        ],
      },
    },
    {
      label: "Things to Do",
      href: "/topics/things-to-do/",
      description: "Museums, views, music and the parts of London people miss.",
      imageKey: "doing",
      // The widest section on the site, so the eight have to cover ground
      // rather than pile up: free, museums, views, music, shopping, the
      // offbeat, and families. Immersive experiences, cabaret and the blue
      // plaques map came out - they are the narrowest of the eleven, and the
      // topic page opens with all of them.
      children: [
        { label: "What's on", href: "/whats-on/" },
        // In for Shopping (23 Nov 2026): the home page no longer lists events, so the nav has to reach them.
        { label: "Big events this year", href: "/whats-on/big-events/" },
        { label: "Free things to do", href: "/articles/free-things-to-do-london/" },
        { label: "Best museums", href: "/articles/best-museums-london/" },
        { label: "Hidden London", href: "/articles/hidden-london-secret-places/" },
        { label: "London with children", href: "/articles/london-with-children/" },
        // Day Trips merged in on 30 Nov 2026 (Rob: the bar was too busy); the comparison page holds the rest.
        { label: "Harry Potter Studio Tour", href: "/articles/harry-potter-studio-tour/" },
        { label: "Day trips from London", href: "/articles/day-trips-from-london/" },
        { label: "All things to do", href: "/topics/things-to-do/" },
      ],
      // Filtered to the current month at build time. This is where the site's
      // freshest and most-searched work lives, and the nav had no idea it
      // existed.
      //
      // Ten entries, but never ten at once: the busiest month is October, where
      // five of these are in season. The rail renders the first four of
      // whatever matches (see inSeason in SiteHeader), which is the number that
      // stands the same height as the eight links and the image. Order matters
      // in October, then - the first four listed are the four that show.
      secondary: {
        title: "This season",
        children: [
          { label: "Black Friday in London", href: "/articles/black-friday-london/", months: [11] },
          { label: "Halloween in London", href: "/articles/halloween-london/", months: [9, 10] },
          // From September: the big ticketed displays go on sale in early
          // October and the best ones sell out, so surfacing it the month
          // before is the useful moment, not the month of.
          { label: "Bonfire Night", href: "/articles/bonfire-night-london/", months: [9, 10, 11], until: [11, 5] },
          { label: "Christmas in London", href: "/articles/christmas-in-london/", months: [10, 11, 12, 1], until: [1, 3] },
          { label: "Christmas markets", href: "/articles/christmas-markets-london/", months: [11, 12] },
          { label: "Winter Wonderland", href: "/articles/hyde-park-winter-wonderland/", months: [10, 11, 12, 1], until: [1, 3] },
          // Fifth in November, so it waits behind the four above; in December
          // Black Friday has gone and it moves up ahead of London in the rain.
          { label: "New Year's Eve", href: "/articles/new-years-eve-london/", months: [11, 12] },
          { label: "London Film Festival", href: "/articles/london-film-festival/", months: [9, 10] },
          { label: "London in the rain", href: "/articles/london-in-the-rain/", months: [1, 2, 11, 12] },
          { label: "London in the snow", href: "/articles/london-in-the-snow/", months: [1, 2] },
          // January and February, the run-up to Valentine's Day.
          { label: "Date ideas", href: "/articles/date-ideas-london/", months: [1, 2] },
          { label: "Best parks and gardens", href: "/articles/best-parks-gardens-london/", months: [4, 5, 6, 7, 8] },
          { label: "Wimbledon tickets", href: "/articles/wimbledon-tickets-guide/", months: [5, 6, 7, 9] },
          { label: "London Marathon", href: "/articles/london-marathon-guide/", months: [3, 4] },
          { label: "Best canal walks", href: "/articles/best-canal-walks-london/", months: [5, 6, 7, 8] },
        ],
      },
      seasonalFallback: [
        { label: "Best London markets", href: "/articles/best-london-markets/" },
        { label: "Best comedy clubs", href: "/articles/best-comedy-clubs-london/" },
        { label: "Filming locations", href: "/articles/london-filming-locations/" },
      ],
    },
    {
      label: "Areas & Stay",
      href: "/topics/london-areas/",
      description: "Every neighbourhood worth your time, and where to stay in them.",
      imageKey: "areas",
      // Areas and Stay merged on 30 Nov 2026 (Rob: the bar was too busy). The areas people arrive
      // knowing the name of, the walking routes, then the stay pages in the rail.
      children: [
        { label: "Best areas to visit", href: "/articles/best-areas-to-visit-london/" },
        { label: "Covent Garden", href: "/articles/covent-garden-area-guide/" },
        { label: "Soho", href: "/articles/soho-area-guide/" },
        { label: "Westminster", href: "/articles/westminster-area-guide/" },
        { label: "South Bank", href: "/articles/south-bank-area-guide/" },
        { label: "Shoreditch", href: "/articles/shoreditch-area-guide/" },
        { label: "Walking routes", href: "/tags/walks/" },
        { label: "All area guides", href: "/topics/london-areas/" },
      ],
      secondary: {
        title: "Where to stay",
        children: [
          { label: "Which area to stay in", href: "/stay/" },
          { label: "Best hostels", href: "/articles/best-hostels-london/" },
          { label: "Capsule & pod hotels", href: "/articles/pod-hotels-london/" },
          { label: "All places to stay", href: "/topics/stay/" },
        ],
      },
    },
    {
      label: "Deals",
      // Its own section since 24 Nov 2026 (Rob): deals are what readers come back for, and the
      // food deals rail inside Eat & Drink only reached food. The hub leads and closes the list.
      href: "/articles/london-deals/",
      description: "Food, theatre, days out, gyms and spas for less.",
      imageKey: "deals",
      children: [
        { label: "Deals near me", href: "/articles/london-deals-near-me/" },
        { label: "Deals ending soon", href: "/articles/london-deals/#deals-ending-soon" },
        { label: "Food deals", href: "/articles/food-deals-london/" },
        { label: "Deals this month", href: "/articles/london-deals-this-month/" },
        { label: "2-for-1 with a train ticket", href: "/articles/national-rail-2for1-london-attractions/" },
        { label: "Cheaper theatre tickets", href: "/articles/london-theatre-guide/" },
        { label: "Student discounts", href: "/articles/london-student-discounts/" },
        { label: "Gym & spa deals", href: "/articles/london-deals/#gyms-spas-cinemas-and-games" },
        { label: "All London deals", href: "/articles/london-deals/" },
      ],
      secondary: {
        title: "More ways to save",
        children: [
          { label: "Cinema deals", href: "/articles/cinema-deals-london/" },
          { label: "Happy hours", href: "/articles/happy-hour-london/" },
          { label: "Kids eat free", href: "/articles/kids-eat-free-london/" },
          { label: "London on a budget", href: "/articles/london-on-a-budget/" },
        ],
      },
    },
    {
      label: "Plan",
      // Was /topics/london-itineraries/, which lists four articles. The panel
      // now carries transport and pre-trip guides as well, so the section
      // landing page has to be the broader one.
      href: "/topics/plan-your-trip/",
      description: "Itineraries built around how much time you really have.",
      imageKey: "plan",
      // Two questions, not one list. The left column answers "how long have I
      // got"; the right answers "what do I need to sort before I fly". Mixed
      // together they read as seven unrelated links. Public toilets was the
      // ninth and answers neither question, so it leaves the panel - it is
      // still in the guides index, in search and in the articles that need it.
      children: [
        // The travel guide leads (30 Nov 2026): it is the overview that links
        // to every planning step. The London Pass link made way to keep eight;
        // the travel guide links to it.
        { label: "Start here: London travel guide", href: "/articles/london-travel-guide/" },
        { label: "Free trip planner", href: "/plan-my-trip/" },
        { label: "How many days you need", href: "/articles/london-itineraries-by-days-and-interests/" },
        { label: "One day — plans by interest", href: "/articles/one-day-london-itineraries-by-interest/" },
        { label: "Three days in London", href: "/articles/three-days-in-london-itinerary/" },
        { label: "Five days in London", href: "/articles/five-days-in-london-itinerary/" },
        // Up the list since it lost its home page tile to food deals.
        { label: "Travel SIM & eSIM", href: "/topics/travel-sim-cards/" },
        { label: "London on a budget", href: "/articles/london-on-a-budget/" },
      ],
      // Four, like every other rail. Fares and the Underground how-to are both
      // one click on from the guide that leads this list, and the airport run
      // is the thing a reader needs before either of them.
      secondary: {
        title: "Getting around",
        children: [
          { label: "Getting around London", href: "/articles/getting-around-london-transport-guide/" },
          { label: "Oyster card guide", href: "/articles/oyster-card-guide-london/" },
          { label: "Heathrow to London", href: "/articles/heathrow-airport-to-london/" },
          { label: "All transport guides", href: "/topics/getting-around-london/" },
          // "Getting around London" used to sit here as well as leading the
          // Getting Around panel next door. A nav section underlines when the
          // page is any of its children, so being in two sections underlined
          // both Plan and Getting Around at once. It belongs to the section
          // named after it, and that section is one click away regardless.
        ],
      },
    },
    // "All Guides" is deliberately NOT here. Six top-level items plus the
    // logo and the search field overran the bar at every laptop width, and
    // this was the one carrying no unique destination: every panel already
    // ends with "All <section> guides", and the footer links it too. The
    // mobile menu renders it explicitly, where there is room.
  ],
  footerNavigation: [
    { label: "About", href: "/#about" },
    { label: "All guides", href: "/guides/" },
    { label: "Plan my trip", href: "/plan-my-trip/" },
    { label: "My list", href: "/my-list/" },
    { label: "Free London emails", href: "/newsletter/" },
    { label: "Privacy", href: "/privacy/" },
    { label: "RSS Feed", href: "/rss.xml" },
  ],
};
