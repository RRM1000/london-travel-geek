import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// Longest seoTitle (or title) a published article may have. See the check
// at the end of the articles schema.
const SEO_TITLE_MAX = 55;

const articles = defineCollection({
  loader: glob({
    base: "./src/content/articles",
    pattern: "**/*.{md,mdx}",
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      seoTitle: z.string().optional(),
      description: z.string(),
      publishedAt: z.coerce.date(),
      updatedAt: z.coerce.date().optional(),
      // The day every venue on a ranked guide was last checked against its own
      // site (open, hours, prices, booking). updatedAt moves on any edit; this
      // moves only on a full check. fullCheckMonths is how often one is due
      // (default 6). scripts/audit-full-checks.mjs lists the overdue guides.
      lastFullCheck: z.coerce.date().optional(),
      fullCheckMonths: z.number().int().positive().optional(),
      sites: z.array(z.enum(["london", "toolkit"])),
      canonicalSite: z.enum(["london", "toolkit"]),
      category: z.string(),
      tags: z.array(z.string()).default([]),
      draft: z.boolean().default(false),
      area: z
        .object({
          // Place name on its own, e.g. "Notting Hill". Titles carry suffixes
          // like "Area Guide", so they cannot be reused for prose.
          name: z.string(),
          zone: z.string(),
          vibe: z.string(),
          walkability: z.number().min(1).max(5),
          timeNeeded: z.string(),
          budget: z.enum(["£", "££", "£££"]),
          bestDay: z.string(),
          bestFor: z.array(z.string()).min(1),
          // A dedicated walking-route guide for this area, surfaced in the
          // At a glance card at the top of the page rather than only in the
          // body. Optional: most areas do not have one yet.
          walkingRoute: z
            .object({
              slug: z.string(),
              // Shown as the link text, so it is the route rather than the
              // article title - "Bank to Tower Bridge", not the full headline.
              label: z.string(),
              // One clause on length or shape, e.g. "11 stops · 3km · 2-3 hrs".
              detail: z.string(),
            })
            .optional(),
          nearestStations: z
            .array(
              z.object({
                name: z.string(),
                lines: z.array(z.string()).min(1),
              }),
            )
            .min(1),
          nearby: z
            .array(
              z.object({
                name: z.string(),
                // Omitted while an adjacent area has no guide of its own yet.
                slug: z.string().optional(),
                minutes: z.number(),
                note: z.string(),
              }),
            )
            .default([]),
        })
        .optional(),
      // A venue with its own upcoming-events strip but no area guide (ExCeL,
      // Olympia) - the exact `venue` string used in src/data/events.json.
      venueEvents: z.string().optional(),
      faq: z
        .array(z.object({ q: z.string(), a: z.string() }))
        .default([]),
      heroImage: image().optional(),
      heroImageAlt: z.string().optional(),
      heroImageCredit: z.string().optional(),
      heroImageSource: z.url().optional(),
      heroImageLicense: z.string().optional(),
      heroImageLicenseUrl: z.url().optional(),
    })
    // Google shows about 600px of a title - roughly 55 characters - and cuts
    // the rest. The result uses seoTitle, or title when there is none.
    .superRefine((data, ctx) => {
      const shown = data.seoTitle ?? data.title;
      const length = [...shown].length;
      if (!data.draft && length > SEO_TITLE_MAX) {
        ctx.addIssue({
          code: "custom",
          path: [data.seoTitle ? "seoTitle" : "title"],
          message: `${length} characters, and Google cuts titles after about ${SEO_TITLE_MAX}. Shorten it: "${shown}"`,
        });
      }
      // Rob, 25 November 2026: every published page has a hero image.
      if (!data.draft && !data.heroImage) {
        ctx.addIssue({
          code: "custom",
          path: ["heroImage"],
          message: "Every published page needs a hero image (landscape, at least 1.3:1). Add heroImage, or keep the page as draft: true.",
        });
      }
      // Rob, 4 October 2026: the updated date is never before the published one.
      if (data.updatedAt && data.updatedAt < data.publishedAt) {
        ctx.addIssue({
          code: "custom",
          path: ["updatedAt"],
          message: `updatedAt is before publishedAt. Set it to the day of the last real edit, on or after publishedAt.`,
        });
      }
    }),
});

export const collections = { articles };
