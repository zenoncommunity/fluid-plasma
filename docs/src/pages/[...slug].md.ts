import type { APIRoute, GetStaticPaths } from "astro";
import { guides } from "../data/charts/guide.ts";
import { sections } from "../data/charts/sections.ts";
import { allRoutes, chartLinks, componentGroups } from "../data/nav.js";
import { repoUrl, siteOrigin } from "../data/site.js";
import { apiDeclaration } from "../lib/cem.js";
import { chartCatalog } from "../lib/chart-catalog.ts";

interface DocEntry {
  slug: string;
  body: string;
}

const rawPages = import.meta.glob<string>("./**/*.astro", {
  query: "?raw",
  import: "default",
  eager: true,
});

function formatTable(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return "";
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  return `${head}\n${sep}\n${body}`;
}

function stripMarkup(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<code>([^<]*)<\/code>/gi, "`$1`")
    .replace(/<strong>([^<]*)<\/strong>/gi, "**$1**")
    .replace(/<em>([^<]*)<\/em>/gi, "*$1*")
    .replace(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, text: string) => {
      const clean = text.replace(/<[^>]+>/g, "").trim();
      const url = href.startsWith("/") ? `${siteOrigin}${href}` : href;
      return `[${clean}](${url})`;
    })
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/(?:p|li|h2|h3|div)>/gi, "\n\n")
    .replace(/<h2[^>]*>/gi, "\n## ")
    .replace(/<h3[^>]*>/gi, "\n### ")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\{" "\}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractSlot(source: string, name: string): string {
  const match = source.match(
    new RegExp(`<Fragment\\s+slot="${name}">([\\s\\S]*?)<\\/Fragment>`, "i"),
  );
  return match ? stripMarkup(match[1]) : "";
}

function renderApi(tag: string, omit: string[] = []): string {
  const declaration = apiDeclaration(tag);
  const parts: string[] = [`## API (\`<${tag}>\`)`];

  const attrs = declaration.attributes.filter(
    (attr: { name: string }) => !omit.includes(attr.name),
  );
  const attrTable = formatTable(
    ["Attribute", "Type", "Default", "Description"],
    attrs.map(
      (attr: {
        name: string;
        type?: { text?: string };
        default?: string;
        description?: string;
      }) => [
        `\`${attr.name}\``,
        `\`${(attr.type?.text ?? "string").replace(/\|/g, "\\|")}\``,
        attr.default ? `\`${attr.default}\`` : "",
        (attr.description ?? "").replace(/\s+/g, " ").trim(),
      ],
    ),
  );
  if (attrTable) parts.push(`### Attributes\n\n${attrTable}`);

  const eventTable = formatTable(
    ["Event", "Description"],
    declaration.events.map((event: { name: string; description?: string }) => [
      `\`${event.name}\``,
      (event.description ?? "").replace(/\s+/g, " ").trim(),
    ]),
  );
  if (eventTable) parts.push(`### Events\n\n${eventTable}`);

  const slotTable = formatTable(
    ["Slot", "Description"],
    declaration.slots.map((slot: { name: string; description?: string }) => [
      slot.name ? `\`${slot.name}\`` : "`default`",
      (slot.description ?? "").replace(/\s+/g, " ").trim(),
    ]),
  );
  if (slotTable) parts.push(`### Slots\n\n${slotTable}`);

  const cssTable = formatTable(
    ["CSS Property", "Default", "Description"],
    declaration.cssProperties.map(
      (prop: { name: string; default?: string; description?: string }) => [
        `\`${prop.name}\``,
        prop.default ? `\`${prop.default}\`` : "",
        (prop.description ?? "").replace(/\s+/g, " ").trim(),
      ],
    ),
  );
  if (cssTable) parts.push(`### CSS custom properties\n\n${cssTable}`);

  return parts.join("\n\n");
}

function buildComponentDoc(slug: string, label: string, desc: string): DocEntry {
  const pageFile =
    slug === "input-group" ? `./components/input-group/index.astro` : `./components/${slug}.astro`;
  const source = rawPages[pageFile] ?? "";
  const item = source.match(/\bitem="([a-z0-9-]+)"/)?.[1] ?? slug;
  const importPath = source.match(/\bimportPath="([^"]+)"/)?.[1] ?? `@znn/fp/components/${item}.ts`;
  const sourcePath =
    item === "icon"
      ? "packages/iconography/src/fp-icon.ts"
      : `packages/components/src/components/${item}.ts`;
  const tags = [...new Set([...source.matchAll(/\btag:\s*"(fp-[a-z0-9-]+)"/g)].map((m) => m[1]))];
  const usage = extractSlot(source, "usage");
  const accessibility = extractSlot(source, "accessibility");

  const lines: string[] = [
    `# ${label}`,
    `> ${desc}`,
    [
      `- Live page: ${siteOrigin}/components/${slug}`,
      ...(tags.length > 0 ? [`- Tag: ${tags.map((t) => `\`<${t}>\``).join(", ")}`] : []),
      `- Source: ${repoUrl}/blob/main/${sourcePath}`,
      `- Install: \`fp add ${item}\``,
      `- Import: \`import "${importPath}";\``,
    ].join("\n"),
  ];
  if (usage) lines.push(`## Usage\n\n${usage}`);
  if (accessibility) lines.push(`## Accessibility\n\n${accessibility}`);
  for (const tag of tags) {
    lines.push(renderApi(tag));
  }

  return { slug: `components/${slug}`, body: lines.join("\n\n") };
}

function buildChartDoc(id: string): DocEntry {
  const link = chartLinks.find((item) => item.path === `/charts/${id}`)!;
  const guide = guides[id as keyof typeof guides];
  const entry = chartCatalog[id as keyof typeof chartCatalog];
  const importPath = `@znn/fp/components/${entry.item}.ts`;
  const sourcePath = `packages/components/src/components/${entry.item}.ts`;

  const fieldsTable = formatTable(
    ["Field", "Type", "Description"],
    entry.fields.map((field: { name: string; type?: string; description?: string }) => [
      `\`${field.name}\``,
      `\`${(field.type ?? "").replace(/\|/g, "\\|")}\``,
      (field.description ?? "").replace(/\s+/g, " ").trim(),
    ]),
  );

  const lines: string[] = [
    `# ${link.label}`,
    `> ${link.desc}`,
    [
      `- Live page: ${siteOrigin}/charts/${id}`,
      `- Tag: \`<${entry.tag}>\``,
      `- Source: ${repoUrl}/blob/main/${sourcePath}`,
      `- Install: \`fp add ${entry.item}\``,
      `- Import: \`import "${importPath}";\``,
    ].join("\n"),
    `## Usage\n\n${guide.usage}`,
    `## Data\n\n${entry.dataNote}\n\n\`\`\`html\n${entry.dataHtml}\n\n<script type="module">\nimport "${importPath}";\n\n${entry.dataTs}\n</script>\n\`\`\``,
    `## States\n\n${guide.empty} Set \`loading\` while data is pending, \`error\` with a message on failure, or \`empty\` to customize the empty message.`,
    `## Accessibility\n\n- ${guide.reading}\n- Loading and empty messages use the status role. Errors use the alert role.`,
    renderApi(entry.tag, entry.omit),
    ...(fieldsTable ? [`## Data fields\n\n${fieldsTable}`] : []),
  ];

  return { slug: `charts/${id}`, body: lines.join("\n\n") };
}

function buildPageDoc(slug: string, title: string, desc: string, pageFile: string): DocEntry {
  const source = rawPages[pageFile] ?? "";
  const bodyMatch = source.match(/<DocLayout[\s\S]*?>([\s\S]*?)<\/DocLayout>/);
  const prose = bodyMatch ? stripMarkup(bodyMatch[1]) : "";
  const lines: string[] = [
    `# ${title}`,
    ...(desc ? [`> ${desc}`] : []),
    [
      `- Live page: ${siteOrigin}/${slug}`,
      `- Source: ${repoUrl}/blob/main/docs/src/pages/${pageFile.replace(/^\.\//, "")}`,
    ].join("\n"),
    ...(prose ? [prose] : []),
  ];
  return { slug, body: lines.join("\n\n") };
}

function collectEntries(): DocEntry[] {
  const entries: DocEntry[] = [];

  for (const group of componentGroups) {
    entries.push({
      slug: `components/${group.slug}`,
      body: [
        `# ${group.label}`,
        `> ${group.links.length} ${group.links.length === 1 ? "component" : "components"} in this category.`,
        `- Live page: ${siteOrigin}/components/${group.slug}`,
        group.links
          .map((link) => `- [${link.label}](${siteOrigin}${link.path}): ${link.desc}`)
          .join("\n"),
      ].join("\n\n"),
    });

    for (const link of group.links) {
      const slug = link.path.split("/").at(-1)!;
      if (slug === "button") continue;
      entries.push(buildComponentDoc(slug, link.label, link.desc));
    }
  }

  entries.push({
    slug: "components",
    body: [
      "# Components",
      `> All ${componentGroups.reduce((n, g) => n + g.links.length, 0)} Fluid Plasma components grouped by category.`,
      `- Live page: ${siteOrigin}/components`,
      ...componentGroups.map(
        (group) =>
          `## ${group.label}\n\n${group.links
            .map((link) => `- [${link.label}](${siteOrigin}${link.path}): ${link.desc}`)
            .join("\n")}`,
      ),
    ].join("\n\n"),
  });

  entries.push({
    slug: "charts",
    body: [
      "# Charts",
      `> All ${chartLinks.length} charts grouped by task.`,
      `- Live page: ${siteOrigin}/charts`,
      chartLinks
        .map((link) => `- [${link.label}](${siteOrigin}${link.path}): ${link.desc}`)
        .join("\n"),
    ].join("\n\n"),
  });

  for (const section of sections) {
    entries.push(buildChartDoc(section.id));
  }

  entries.push(
    buildPageDoc(
      "components/input-group/lab",
      "Input group lab",
      "One field and its action in a row, apart or joined into one bar.",
      "./components/input-group/lab.astro",
    ),
  );

  for (const route of allRoutes) {
    if (
      route.path === "/" ||
      route.path === "/components" ||
      route.path === "/charts" ||
      route.path.startsWith("/components/") ||
      route.path.startsWith("/charts/")
    ) {
      continue;
    }
    const slug = route.path.replace(/^\//, "");
    entries.push(buildPageDoc(slug, route.label, route.desc, `./${slug}.astro`));
  }

  return entries;
}

export const getStaticPaths: GetStaticPaths = () =>
  collectEntries().map((entry) => ({
    params: { slug: entry.slug },
    props: { body: entry.body },
  }));

export const GET: APIRoute = ({ props }) =>
  new Response(`${(props as { body: string }).body.trim()}\n`, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
