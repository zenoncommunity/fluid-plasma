import type { APIRoute } from "astro";
import { repoUrl, siteOrigin } from "../../data/site.js";
import { apiDeclaration } from "../../lib/cem.js";

const declaration = apiDeclaration("fp-button");

const formatTable = (headers: string[], rows: string[][]): string => {
  if (rows.length === 0) return "";
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  return `${head}\n${sep}\n${body}`;
};

const attributesTable = formatTable(
  ["Attribute", "Type", "Default", "Description"],
  declaration.attributes.map(
    (attr: { name: string; type?: { text?: string }; default?: string; description?: string }) => [
      `\`${attr.name}\``,
      `\`${(attr.type?.text ?? "string").replace(/\|/g, "\\|")}\``,
      attr.default ? `\`${attr.default}\`` : "",
      (attr.description ?? "").replace(/\s+/g, " ").trim(),
    ],
  ),
);

const eventsTable = formatTable(
  ["Event", "Description"],
  declaration.events.map((event: { name: string; description?: string }) => [
    `\`${event.name}\``,
    (event.description ?? "").replace(/\s+/g, " ").trim(),
  ]),
);

const body = `# Button

> Starts an action or submits a form.

- Live page: ${siteOrigin}/components/button
- Tag: \`<fp-button>\`
- Source: ${repoUrl}/blob/main/packages/components/src/components/button.ts
- Install: \`fp add button\`
- Import: \`import "@znn/fp/components/button.ts";\`

## Usage

Use **Button** when a press changes something: send, stake, save. It renders a native button, so forms and keyboards work without extra code. For an icon without text, use [Icon button](${siteOrigin}/components/icon-button). For navigation inside a sentence, use [Link](${siteOrigin}/components/link).

\`\`\`html
<fp-button size="l">Stake</fp-button>
<fp-button variant="secondary" size="l">View pillar</fp-button>
<fp-button variant="outline" size="l" icon="plus">New address</fp-button>
\`\`\`

## Do's and Don'ts

- Do: Start the label with a verb that names the result (\`<fp-button>Delegate</fp-button>\`).
- Don't: Use a vague label such as OK or Submit (\`<fp-button>OK</fp-button>\`).
- Do: Keep one primary button in a view.
- Don't: Make every button primary. Nothing stands out.

## Examples

### Variants

Use \`primary\` for the one action that matters most in a view and \`secondary\`, the ink pill, for alternatives. \`destructive\` is for actions that delete or revoke. \`outline\` and \`ghost\` are quiet actions on the page.

\`\`\`html
<fp-button>Stake</fp-button>
<fp-button variant="secondary">View pillar</fp-button>
<fp-button variant="destructive">Revoke</fp-button>
<fp-button variant="outline">Cancel</fp-button>
<fp-button variant="ghost">Skip</fp-button>
\`\`\`

### Sizes

\`s\` is 32px tall. \`m\`, \`l\` and \`xl\` are 40px, 48px and 56px at the smallest viewport and grow with the fluid type scale.

\`\`\`html
<fp-button size="s">Small</fp-button>
<fp-button>Medium</fp-button>
<fp-button size="l">Large</fp-button>
<fp-button size="xl">Extra large</fp-button>
\`\`\`

### Nested

A button inside another ink component is a squircle, not a pill: use \`variant="nested"\`.

\`\`\`html
<div class="fp-ink-surface fp-squircle-l">
  <fp-button variant="nested">Details</fp-button>
  <fp-button variant="nested" icon="copy">Copy</fp-button>
</div>
\`\`\`

### Icons

\`icon\` places an icon before the text and \`trailing\` after it.

\`\`\`html
<fp-button icon="plus">New address</fp-button>
<fp-button variant="secondary" trailing="caret-right">Continue</fp-button>
\`\`\`

### As a link

With \`href\` the button renders a link. Use it when the result is navigation.

\`\`\`html
<fp-button href="/components/icon-button" trailing="caret-right">Icon buttons</fp-button>
\`\`\`

### Loading and disabled

\`loading\` keeps the button's width, shows the moon spinner and blocks clicks. Prefer it over \`disabled\` while a request is in flight, so the action doesn't appear to vanish.

\`\`\`html
<fp-button loading>Sending</fp-button>
<fp-button variant="secondary" loading>Sending</fp-button>
<fp-button variant="outline" loading>Sending</fp-button>
<fp-button disabled>Unavailable</fp-button>
\`\`\`

### In a form

Set \`type="submit"\` or \`type="reset"\`. The inner native button takes part in the form directly, including \`name\` and \`value\`.

\`\`\`html
<form>
  <fp-input label="Amount" name="amount" trailing="ZNN" required></fp-input>
  <fp-button type="submit">Send</fp-button>
</form>
\`\`\`

## Accessibility

- The text is the accessible name. \`aria-label\` and \`aria-labelledby\` are forwarded to the native control.
- Space and Enter activate it; focus shows a halo.
- While loading, the button sets \`aria-busy\`.

## API (\`<fp-button>\`)

### Attributes

${attributesTable}
${eventsTable ? `\n### Events\n\n${eventsTable}\n` : ""}`;

export const GET: APIRoute = () =>
  new Response(`${body.trim()}\n`, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
