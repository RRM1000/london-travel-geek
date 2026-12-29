// How a reader likes to get around, and what each choice changes in the plan: walkers get our walking routes
// and days close enough to walk, Tube riders can cross town once a day, and boat lovers get boat trips.
// Prices are the ones on thames-river-cruises-london, thames-dinner-cruises, regents-canal-boat-trips and the
// fares guide. When one of those pages changes a price, change it here too, then deploy the newsletter function.
import type { Slot, Travel } from "./types.ts";

export const TRAVEL: Travel[] = ["walk", "tube", "bus", "boat"];
type Pt = { lat: number; lng: number };
const SITE = "https://www.londontravelgeek.co.uk/articles";
const gyg = (id: number) => `https://www.getyourguide.com/activity/-t${id}?partner_id=WWP7I0R&cmp=trip-planner`;

/** River bus piers all on the one route, in order from west to east (positions from TfL). */
export const PIERS = [
  { name: "Battersea Power Station", lat: 51.4835, lng: -0.1442, east: false },
  { name: "Westminster", lat: 51.5016, lng: -0.1237, east: false },
  { name: "London Eye", lat: 51.5036, lng: -0.1194, east: false },
  { name: "Embankment", lat: 51.5074, lng: -0.1214, east: false },
  { name: "Bankside", lat: 51.5084, lng: -0.0964, east: false },
  { name: "London Bridge City", lat: 51.5066, lng: -0.0848, east: false },
  { name: "Tower", lat: 51.5078, lng: -0.0791, east: false },
  { name: "Canary Wharf", lat: 51.5057, lng: -0.0285, east: true },
  { name: "Greenwich", lat: 51.4836, lng: -0.0097, east: true },
  { name: "North Greenwich", lat: 51.5021, lng: 0.0088, east: true },
];
export const GREENWICH: Pt = PIERS[8];
export const CAMDEN_LOCK: Pt = { lat: 51.5415, lng: -0.1465 };
const LITTLE_VENICE: Pt = { lat: 51.5222, lng: -0.1822 };
const TOWER: Pt = PIERS[6], WESTMINSTER: Pt = PIERS[1];

/** Where our walks finish, so the next stop can be near the end and not the start. From src/data/routeMaps. */
export const WALK_END: Record<string, Pt> = Object.fromEntries(Object.entries({
  "bankside-and-borough-walk": [51.5099, -0.0985], "canary-wharf-to-greenwich-walk": [51.4774, -0.0008],
  "chelsea-belgravia-plaques-walk": [51.4986, -0.1544], "christmas-lights-walk-london": [51.5085, -0.1285],
  "christmas-walk-london": [51.511, -0.1268], "city-of-london-walk": [51.5065, -0.0717], "covent-garden-walk": [51.5117, -0.1174],
  "fitzrovia-mayfair-walk": [51.505, -0.144], "hampstead-heath-primrose-hill-walk": [51.5395, -0.1608],
  "harry-potter-filming-locations-walk": [51.4945, -0.1229], "kings-cross-camden-canal-walk": [51.5423, -0.1479],
  "notting-hill-colourful-houses": [51.5178, -0.2028], "regents-park-marylebone-walk": [51.5156, -0.1504],
  "shoreditch-spitalfields-walk": [51.5166, -0.0749], "soho-chinatown-walk": [51.5118, -0.1311],
  "south-bank-walk": [51.5055, -0.0754], "wapping-to-canary-wharf-walk": [51.5061, -0.0176], "westminster-walk": [51.5085, -0.1285],
}).map(([k, [lat, lng]]) => [k, { lat, lng }]));

export const WATER_WALKS = new Set(["south-bank-walk", "wapping-to-canary-wharf-walk", "canary-wharf-to-greenwich-walk",
  "regents-canal-towpath", "kings-cross-camden-canal-walk"]);

const at = (a: Pt, b: Pt) => [a.lat, a.lng, b.lat, b.lng];

export function greenwichBoat(shoestring: boolean): Slot {
  return {
    slot: "morning", kind: "boat", slug: "boat-to-greenwich", title: "Boat to Greenwich", area: "Westminster Pier",
    text: (shoestring
      ? "Take the Uber Boat river bus from Westminster Pier, past St Paul's and the Tower and under Tower Bridge. It is £12.40 by contactless, half price for children, and boats run every 10 to 20 minutes."
      : "Down the river from Westminster Pier, past St Paul's and the Tower and under Tower Bridge, in about an hour with live commentary. From £14.62 one way online, or £12.40 by contactless on the faster Uber Boat, which has no commentary.")
      + " Come back by DLR from Cutty Sark station.",
    url: `${SITE}/thames-river-cruises-london/`, bookAhead: false, checkTimes: true, at: at(WESTMINSTER, GREENWICH),
    tour: { title: "Westminster to Greenwich cruise", url: gyg(71379) },
  };
}
export function canalBoat(): Slot {
  return {
    slot: "morning", kind: "boat", slug: "canal-boat-little-venice-camden", title: "Canal boat from Little Venice to Camden", area: "Little Venice",
    text: "The London Waterbus takes about 45 minutes along the Regent's Canal, past London Zoo to Camden Lock. £17 one way for adults and £14 for children, sold online only. There are about five steep steps down to the boat. Nearest station: Warwick Avenue.",
    url: `${SITE}/regents-canal-boat-trips/`, bookAhead: true, checkTimes: true, at: at(LITTLE_VENICE, CAMDEN_LOCK),
  };
}
export function eveningCruise(treat: boolean): Slot {
  return treat
    ? {
      slot: "evening", kind: "boat", slug: "thames-dinner-cruise", title: "Dinner cruise on the Thames", area: "Westminster Pier",
      text: "Three courses and a live singer on a three-hour sailing from Westminster Pier at 7.45pm. From £79; ages 13 and over, smart casual.",
      url: `${SITE}/thames-dinner-cruises/`, bookAhead: true, checkTimes: true, at: at(WESTMINSTER, WESTMINSTER),
      tour: { title: "Thames dinner cruise", url: gyg(5275) },
    }
    : {
      slot: "evening", kind: "boat", slug: "thames-evening-cruise", title: "Evening cruise with canapés", area: "Tower Pier",
      text: "Two hours on the river from Tower Pier at 6.30pm, with canapés and live singers. About £45; there are no fixed seats, so board early for one by a window.",
      url: `${SITE}/thames-dinner-cruises/`, bookAhead: true, checkTimes: true, at: at(TOWER, TOWER),
      tour: { title: "Evening cruise with bubbly and canapés", url: gyg(29923) },
    };
}
export function riverBus(from: typeof PIERS[number], to: typeof PIERS[number]): Slot {
  return {
    slot: "afternoon", kind: "boat", slug: `river-bus-${from.name}-${to.name}`.toLowerCase().replace(/ /g, "-"),
    title: `River bus from ${from.name} to ${to.name}`, area: `${from.name} Pier`,
    text: `Uber Boat runs every 10 to 20 minutes. Touch in and out with contactless or Oyster: ${from.east || to.east ? "£12.40" : "£10.80"} one way.`,
    url: `${SITE}/how-to-use-london-river-boats/`, bookAhead: false, checkTimes: false, at: at(from, to),
  };
}

export function travelTips(travel: Travel[], lastDay: string | null) {
  const tips: { title: string; text: string; url: string }[] = [];
  // Tube fares are due to change in March 2027.
  const fares = !!lastDay && lastDay < "2027-03-01";
  if (travel.includes("walk")) tips.push({
    title: "On foot",
    text: "Each of our walks opens with a map and numbered stops, so you can join or leave at any point. If you'd rather follow a guide, this compares the walking tours.",
    url: `${SITE}/best-walking-tours-london/`,
  });
  if (travel.includes("tube")) tips.push({
    title: "Paying on the Tube",
    text: `Touch in and out with the same contactless card or phone every time, so the daily cap works.${fares ? " A Zone 1 single is £3.10 at peak times and Zones 1 and 2 stop charging at £8.90 a day." : ""}`,
    url: `${SITE}/london-public-transport-costs-and-fares/`,
  });
  if (travel.includes("bus")) tips.push({
    title: "By bus",
    text: "A bus is £1.85, more buses within the hour are free, and a day stops at £5.55. Pay with contactless or Oyster: buses take no cash.",
    url: `${SITE}/how-to-use-london-buses-and-trams/`,
  }, {
    title: "Open-top sightseeing buses",
    text: "The hop-on hop-off routes, compared on price, stops and commentary.",
    url: `${SITE}/london-tour-buses-compared/`,
  });
  if (travel.includes("boat")) tips.push({
    title: "More boat trips",
    text: "Speedboats from £59.95, lunch cruises from £43 and the seasonal boat to Kew and Hampton Court, compared.",
    url: `${SITE}/thames-river-cruises-london/`,
  });
  return tips;
}
