// Loads everything the itinerary engine reads. Read-only.
// `query(sql, params)` returns rows: Deno passes a Supabase wrapper, Node passes pg.
// Hotels and theatre shows come from the planner_assets table, copied from src/data by
// scripts/planner/sync-assets.mjs, because an edge function cannot read the site's source tree.
import type { PlannerData } from "./types.ts";

export type Query = (sql: string, params?: unknown[]) => Promise<any[]>;

// pg returns DATE as a local-midnight Date; a Supabase wrapper returns a string.
function iso(v: any): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, "0");
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}
const num = (v: any) => (v == null ? null : Number(v));

export async function loadPlannerData(query: Query, opts: { hotels?: any[] } = {}): Promise<PlannerData> {
  const attractions = (await query("select * from attractions order by slug")).map((r) => ({
    ...r,
    lat: num(r.lat), lng: num(r.lng), adult_price_gbp: num(r.adult_price_gbp),
    visit_minutes: num(r.visit_minutes), checked_on: iso(r.checked_on),
  }));

  // Recommended, dated events only: the major-events layer, exhibitions, markets, sport.
  // Conventions are trade shows, so they stay out. Theatre runs are not in this layer.
  // Film screenings (the film-screenings sub-option) come from the same table; their venues are matched to a
  // place by name when the event row has no place id.
  const events = (await query(
    `select e.id, e.name, e.type, e.venue_name, e.starts_on, e.ends_on, e.url, e.attributes,
            coalesce(p.lat, v.lat) as lat, coalesce(p.lng, v.lng) as lng, p.area as place_area
       from events e left join places p on p.id = e.place_id
       left join lateral (select lat, lng from places q
                           where p.lat is null and q.lat is not null
                             and lower(q.name) = lower(case when e.venue_name = 'Barbican Arts Centre' then 'Barbican Centre'
                                       when e.venue_name = 'Lord''s' then 'Lord''s MCC Cricket Museum'
                                       else e.venue_name end)
                           limit 1) v on true
      where ((e.recommended and e.type <> 'exhibition-convention') or e.type = 'film')
        and coalesce(e.ends_on, e.starts_on) >= current_date
        and (e.starts_on is null or e.starts_on <= current_date + 400)
      order by e.starts_on nulls first, e.id`,
  )).map((r) => ({ ...r, id: String(r.id), starts_on: iso(r.starts_on), ends_on: iso(r.ends_on), lat: num(r.lat), lng: num(r.lng) }));

  // Places to eat or drink: ours (recommended) plus any open place with a cheap-eats deal,
  // so a shoestring trip has something to point at. Open places only.
  const places = await query(
    `select p.id, p.slug, p.name, p.category, p.area, p.lat, p.lng, p.price_band, p.website,
            p.booking_url, p.nearest_station, p.typical_spend, p.recommended, p.subcategory,
            p.attributes->'bookingWindow' as booking_window, p.attributes->>'Booking Requirements' as booking_req,
            r.cuisine, r.score,
            (select a.url from place_articles a
              where a.place_id = p.id and not a.draft and a.kind = 'entry' and a.article_slug !~ 'hotel|where-to-stay|aparthotel'
              order by (a.kind = 'entry') desc, a.updated_at desc limit 1) as article_url
       from places p left join place_rankings r on r.place_id = p.id
      where p.status = 'open' and p.lat is not null and p.category in ('restaurant','cafe','pub','bar','street_food')
        and (p.recommended or exists (select 1 from deals d where d.place_id = p.id
              and d.type in ('set-menu','day-deal','price-hook','meal-deal','kids-eat-free','pre-theatre')
              and (d.ends_on is null or d.ends_on >= current_date)))`,
  );
  const deals = await query(
    `select place_id, type, offer, price, days, times, conditions, branches
       from deals
      where type in ('set-menu','day-deal','price-hook','meal-deal','kids-eat-free','pre-theatre')
        and (ends_on is null or ends_on >= current_date)`,
  );
  const dealsByPlace = new Map<string, any[]>();
  for (const d of deals) {
    const k = String(d.place_id);
    if (!dealsByPlace.has(k)) dealsByPlace.set(k, []);
    dealsByPlace.get(k)!.push(d);
  }
  const food = places.map((p) => ({
    ...p, id: String(p.id), lat: num(p.lat), lng: num(p.lng), score: num(p.score),
    deals: dealsByPlace.get(String(p.id)) ?? [],
  }));

  const tours = (await query("select slug, provider, provider_id, title, rating, review_count from tours where provider = 'getyourguide'"))
    .map((t) => ({ ...t, rating: num(t.rating) }));

  const assets = new Map<string, any>();
  for (const r of await query("select key, data from planner_assets where key in ('hotels', 'shows')")) {
    assets.set(r.key, typeof r.data === "string" ? JSON.parse(r.data) : r.data);
  }
  const hotels = opts.hotels ?? assets.get("hotels") ?? [];
  const shows = assets.get("shows") ?? [];
  return { attractions, events, food, hotels, tours, shows };
}
