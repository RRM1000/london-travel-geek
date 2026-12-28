import type { APIRoute } from "astro";
import attractions from "../../data/attractions/attractions.json";
import restaurantData from "../data/restaurants.json";
import activityData from "../data/activities.json";
import hiddenLondonData from "../data/hiddenLondon.json";
import hotelData from "../data/hotels.json";
import { restaurantMaps } from "../data/restaurantMaps";
import { hotelMaps } from "../data/hotelMaps";
import { routeMaps } from "../data/routeMaps";
import { slug } from "../../supabase/functions/saved-list/merge.ts";

// Where saved places are, for the map on /my-list/. `at` is keyed by guide and heading ("guide#anchor"),
// from the guides' own maps. `names` is by place name, and leaves out any name with branches more than
// about 300 metres apart, because we can't tell which one was saved. A walk is where it starts.
export const prerender = true;
type Row = { name: string; area?: string | null; lat?: number | null; lng?: number | null };
type At = [number, number];
const r = (n: number) => +n.toFixed(5);

export const GET: APIRoute = () => {
  const at: Record<string, At> = {};
  const names = new Map<string, At | null>();
  const name = (n: string, lat?: number | null, lng?: number | null) => {
    if (lat == null || lng == null) return;
    const key = slug(n);
    const have = names.get(key);
    if (have === undefined) names.set(key, [r(lat), r(lng)]);
    else if (have && (Math.abs(have[0] - lat) > 0.003 || Math.abs(have[1] - lng) > 0.0045)) names.set(key, null);
  };
  for (const maps of [restaurantMaps, hotelMaps, routeMaps]) {
    for (const [guide, pins] of Object.entries(maps)) {
      const seen = new Map<string, number>();
      for (const p of pins) if (p.articleAnchor) seen.set(p.articleAnchor, (seen.get(p.articleAnchor) ?? 0) + 1);
      for (const p of pins) {
        // One heading over several branches has no single place.
        if (p.articleAnchor && seen.get(p.articleAnchor) === 1) at[`${guide}${p.articleAnchor}`] = [r(p.latitude), r(p.longitude)];
        if (maps === routeMaps) continue;
        name(p.name, p.latitude, p.longitude);
        if ("area" in p && p.area) name(`${p.name}, ${p.area}`, p.latitude, p.longitude);
      }
    }
  }
  for (const [guide, stops] of Object.entries(routeMaps)) if (stops[0]) at[guide] = [r(stops[0].latitude), r(stops[0].longitude)];
  for (const row of [
    ...(restaurantData.restaurants as Row[]), ...(activityData.activities as Row[]), ...(hotelData.hotels as Row[]),
    ...(hiddenLondonData.spots as Row[]), ...(attractions as Row[]),
  ]) {
    name(row.name, row.lat, row.lng);
    // Guides head a branch "Oma, Borough Market".
    if (row.area) name(`${row.name}, ${row.area}`, row.lat, row.lng);
  }
  return new Response(JSON.stringify({ at, names: Object.fromEntries([...names].filter(([, v]) => v)) }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
