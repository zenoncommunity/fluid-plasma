import type { APIRoute } from "astro";
import components from "../../../packages/components/custom-elements.json";
import iconography from "../../../packages/iconography/custom-elements.json";
import { groups } from "../data/nav.js";
import { repoUrl, siteOrigin } from "../data/site.js";
import { chartCatalog } from "../lib/chart-catalog.ts";

interface Module {
  path: string;
  declarations?: { tagName?: string }[];
}

interface Route {
  path: string;
  label: string;
  desc: string;
}

const pageSources = import.meta.glob<string>("./components/*.astro", {
  query: "?raw",
  import: "default",
  eager: true,
});

const modules = [
  ...(components.modules as Module[]).map((module) => ({ root: "packages/components", module })),
  ...(iconography.modules as Module[]).map((module) => ({ root: "packages/iconography", module })),
];

const tagsOf = (module: Module) =>
  (module.declarations ?? []).flatMap((declaration) => declaration.tagName ?? []);

const knownTags = new Set(modules.flatMap(({ module }) => tagsOf(module)));

const moduleNamed = (name: string) =>
  modules.find(({ module }) => module.path.endsWith(`/${name}.ts`));

function reference(path: string): string[] {
  const [, section, slug] = path.split("/");
  if (!slug) return [];
  const source = pageSources[`./components/${slug}.astro`] ?? "";
  const item =
    section === "charts"
      ? chartCatalog[slug]?.item
      : (source.match(/\bitem="([a-z0-9-]+)"/)?.[1] ?? slug);
  if (!item) return [];
  const documented =
    section === "charts"
      ? [chartCatalog[slug].tag]
      : [...source.matchAll(/\btag: "(fp-[a-z0-9-]+)"/g)].map((match) => match[1]);
  const found = moduleNamed(item) ?? moduleNamed(`fp-${item}`);
  const listed = documented.length > 0 ? documented : found ? tagsOf(found.module) : [];
  const tags = [...new Set(listed)].filter((tag) => knownTags.has(tag));
  return [
    ...(tags.length > 0 ? [`Tags ${tags.map((tag) => `\`${tag}\``).join(", ")}.`] : []),
    ...(found ? [`Source \`${found.root}/${found.module.path}\`.`] : []),
  ];
}

const entry = ({ path, label, desc }: Route) =>
  `- [${label}](${siteOrigin}${path}): ${[desc, ...reference(path)].join(" ")}`;

const section = (heading: string, links: Route[]) =>
  `## ${heading}\n\n${links.map(entry).join("\n")}`;

const sections = groups.flatMap((group) => [
  ...(group.links.length > 0 ? [section(group.label, group.links)] : []),
  ...(group.subgroups ?? []).map((sub) => section(`${group.label}: ${sub.label}`, sub.links)),
]);

const raw = `${repoUrl.replace("github.com", "raw.githubusercontent.com")}/main`;

const body = [
  "# Fluid Plasma",
  "> The Zenon Community design system: web components, `--fp-*` design tokens and docs.",
  [
    `Repository: ${repoUrl}. Source paths below are relative to its root.`,
    "Each component is a custom element. Copy one into a project with `fp add <name>`.",
    "Component and chart pages are HTML and include the API tables.",
  ].join("\n"),
  ...sections,
  [
    "## Machine readable API",
    "",
    `- [Components manifest](${raw}/packages/components/custom-elements.json): Custom Elements Manifest with attributes, events, slots and CSS properties.`,
    `- [Icons manifest](${raw}/packages/iconography/custom-elements.json): Custom Elements Manifest for the icon element.`,
  ].join("\n"),
].join("\n\n");

export const GET: APIRoute = () =>
  new Response(`${body}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
