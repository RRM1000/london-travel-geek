// The guides our emails can feature, with a photo each: the most-read ones, the seasonal ones and anything
// published in the last two months. The mailer (supabase/functions/mailer) picks a few per edition, because an
// email can't read the content collection. Photos are cropped to 3:2 and sized for an email; the file name only
// changes when the photo does, so an email sent last month still shows its pictures.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getImage } from "astro:assets";
import { activeSite } from "../../sites";
import { articleScore } from "../../lib/pageAnalytics";
import seasonalPages from "../../../data/seasonal-pages.json";

const SITE = "https://www.londontravelgeek.co.uk";
const MOST_READ = 60;
const NEW_FOR_DAYS = 62;

const windowsFor = (slug: string): string[][] | null => {
  const rule = seasonalPages.rules.find((r) => new RegExp(r.match).test(slug));
  return rule && "windows" in rule ? (rule.windows as string[][]) : null;
};

export const GET: APIRoute = async () => {
  const all = (await getCollection("articles")).filter(
    (a) => !a.data.draft && a.data.sites.includes(activeSite.id) && a.data.heroImage,
  );
  const ranked = [...all].sort((a, b) => articleScore(b.id) - articleScore(a.id));
  const since = Date.now() - NEW_FOR_DAYS * 86400000;
  const picked = new Set([
    ...ranked.slice(0, MOST_READ),
    ...all.filter((a) => windowsFor(a.id)),
    ...all.filter((a) => a.data.publishedAt.valueOf() >= since),
  ]);
  const guides = await Promise.all([...picked].map(async (a) => {
    const photo = await getImage({ src: a.data.heroImage!, width: 720, height: 480, fit: "cover", format: "jpg", quality: 68 });
    return {
      slug: a.id,
      title: a.data.title,
      description: a.data.description,
      category: a.data.category,
      url: `${SITE}/articles/${a.id}/`,
      image: new URL(photo.src, SITE).href,
      alt: a.data.heroImageAlt ?? "",
      published: a.data.publishedAt.toISOString().slice(0, 10),
      score: articleScore(a.id),
      season: windowsFor(a.id),
    };
  }));
  guides.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  return new Response(JSON.stringify({ guides }), { headers: { "content-type": "application/json; charset=utf-8" } });
};
