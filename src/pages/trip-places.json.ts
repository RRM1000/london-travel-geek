import type { APIRoute } from "astro";
import attractions from "../../data/attractions/attractions.json";
import venues from "../../data/trip-venues.json";
import restaurantData from "../data/restaurants.json";
import activityData from "../data/activities.json";
import hiddenLondonData from "../data/hiddenLondon.json";
import { routeMaps } from "../data/routeMaps";

// Where every place a trip plan can name is, keyed by the slug the plan carries, so /my-trip/ can ask TfL how
// long each leg takes. A walk also gives where it ends: [lat, lng, endLat, endLng]. `v:` keys are theatres
// and stadiums by name, for shows and matches, whose slot names the venue as its area.
export const prerender = true;

type Row = { slug: string; lat?: number | null; lng?: number | null; kind?: string; guide?: string | null };
const r = (n: number) => +n.toFixed(5);

export const GET: APIRoute = () => {
  const out: Record<string, number[]> = {};
  for (const row of [
    ...(hiddenLondonData.spots as Row[]),
    ...(restaurantData.restaurants as Row[]),
    ...(activityData.activities as Row[]),
    ...(attractions as Row[]),
  ]) {
    if (row.lat == null || row.lng == null) continue;
    const stops = row.kind === "walk" && row.guide ? routeMaps[row.guide]?.filter((s) => s.onRoute !== false) : undefined;
    const last = stops?.at(-1);
    out[row.slug] = stops?.length && last
      ? [r(stops[0].latitude), r(stops[0].longitude), r(last.latitude), r(last.longitude)]
      : [r(row.lat), r(row.lng)];
  }
  for (const [name, at] of Object.entries(venues)) out[`v:${name.toLowerCase()}`] = at;
  return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json; charset=utf-8" } });
};
