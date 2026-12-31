import type { APIRoute } from "astro";
import { allRoutes, componentGroups } from "../data/nav.js";

export const GET: APIRoute = ({ site }) => {
  const paths = new Set([
    "/components",
    "/components/input-group/lab",
    ...allRoutes.map(({ path }) => path),
    ...componentGroups.map(({ slug }) => `/components/${slug}`),
  ]);
  const urls = Array.from(paths, (path) => {
    const url = new URL(path === "/" ? path : `${path}/`, site);
    return `  <url><loc>${url.href.replaceAll("&", "&amp;")}</loc></url>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
