// Gives every internal page link in the built HTML its trailing slash.
//
// WHY
// Every page is published at /path/ and declares that as its canonical, but
// markdown and components linked to /path. The host answered both, so Google
// met two copies of each page, followed the canonical, and filed the linked
// copy as a duplicate. Strong articles survived it. The weakly linked pages -
// the /restaurants/area/ and /restaurants/cuisine/ lists - sat in Search
// Console as "Discovered - currently not indexed" or unknown: on 20 December
// 2026, 118 pages, with 3,448 unslashed internal links across 756 pages.
// vercel.json now redirects /path to /path/ as well, so an outside link to the
// bare form lands on the right page; this keeps our own links from needing it.
//
// Rewritten: href="/x" and href="/x#y" / "/x?y" where /x has no file extension.
// Left alone: "/", anything already ending in "/", files (/rss.xml, /a.jpg),
// external and protocol-relative links.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LINK = /href="(\/(?!\/)[^"#?]*?)([#?][^"]*)?"/g;

export function slashHref(html) {
  let changed = 0;
  const out = html.replace(LINK, (whole, p, rest = "") => {
    if (p === "/" || p.endsWith("/") || /\.[a-z0-9]{1,12}$/i.test(p)) return whole;
    changed++;
    return `href="${p}/${rest}"`;
  });
  return { out, changed };
}

async function* htmlFiles(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name.endsWith(".html")) yield full;
  }
}

export default function slashLinks() {
  return {
    name: "slash-links",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        let files = 0, links = 0;
        for await (const file of htmlFiles(root)) {
          const html = await fs.readFile(file, "utf8");
          const { out, changed } = slashHref(html);
          if (changed) { await fs.writeFile(file, out); files++; links += changed; }
        }
        logger.info(`added the trailing slash to ${links} internal links in ${files} pages`);
      },
    },
  };
}
