import { expect, test } from "vitest";
import manifestJson from "../custom-elements.json";

interface CemNameEntry {
  name: string;
}

interface CemMember {
  kind: string;
  name: string;
  static?: boolean;
  privacy?: string;
  type?: { text: string };
}

interface CemClassDeclaration {
  kind: string;
  name: string;
  tagName?: string;
  customElement?: boolean;
  attributes?: CemNameEntry[];
  events?: CemNameEntry[];
  slots?: CemNameEntry[];
  members?: CemMember[];
}

interface CemModule {
  path: string;
  declarations: CemClassDeclaration[];
  exports?: { kind: string; name: string; declaration?: { name: string; module: string } }[];
}

interface CemManifest {
  schemaVersion: string;
  modules: CemModule[];
}

const cem = manifestJson as CemManifest;

function element(tagName: string): { decl: CemClassDeclaration; mod: CemModule } {
  for (const mod of cem.modules) {
    const decl = mod.declarations.find((d) => d.tagName === tagName);
    if (decl) return { decl, mod };
  }
  throw new Error(`<${tagName}> missing from custom-elements.json — run npm run cem`);
}

function publicProperties(decl: CemClassDeclaration): Map<string, string> {
  const properties = new Map<string, string>();
  for (const member of decl.members ?? []) {
    if (member.kind !== "field") continue;
    if (member.static) continue;
    if (member.privacy) continue;
    if (!member.type?.text) continue;
    properties.set(member.name, member.type.text);
  }
  return properties;
}

test("manifest declares schema 1.0.0 and both component elements", () => {
  expect(cem.schemaVersion).toBe("1.0.0");
  const tags = cem.modules
    .flatMap((mod) => mod.declarations)
    .filter((decl) => decl.tagName)
    .map((decl) => decl.tagName);
  expect(tags).toEqual([
    "fp-action-button",
    "fp-amount",
    "fp-asset-card",
    "fp-asset-card-stack",
    "fp-avatar-group",
    "fp-avatar",
    "fp-badge",
    "fp-balance-chart",
    "fp-banner",
    "fp-bar-chart",
    "fp-blockquote",
    "fp-bottom-sheet",
    "fp-crumb",
    "fp-breadcrumbs",
    "fp-button-group",
    "fp-button",
    "fp-calendar-day",
    "fp-calendar",
    "fp-card",
    "fp-carousel",
    "fp-chat-composer",
    "fp-chat-message-list",
    "fp-chat-message",
    "fp-chat-system-message",
    "fp-chat-tool-calls",
    "fp-checkbox",
    "fp-choice-card",
    "fp-selectable-card-group",
    "fp-citation",
    "fp-city-node-map",
    "fp-code-diff",
    "fp-code",
    "fp-collapsible",
    "fp-combobox",
    "fp-command-palette",
    "fp-comment-pin",
    "fp-complex-selector",
    "fp-composed-chart",
    "fp-context-menu",
    "fp-copy-text",
    "fp-country-node-map",
    "fp-date-picker",
    "fp-date-time-input",
    "fp-dialog",
    "fp-divider",
    "fp-dot",
    "fp-drawer",
    "fp-empty",
    "fp-epoch-bars-chart",
    "fp-field",
    "fp-file-input",
    "fp-footer",
    "fp-freshness-line",
    "fp-header",
    "fp-heatmap-chart",
    "fp-holder-bubble-map",
    "fp-holders-treemap-chart",
    "fp-hourly-bars-chart",
    "fp-hover-card",
    "fp-icon-button",
    "fp-info-tip",
    "fp-input-group",
    "fp-input",
    "fp-kbd",
    "fp-key-value-row",
    "fp-key-value-list",
    "fp-label",
    "fp-lightbox",
    "fp-link",
    "fp-liquid-line-chart",
    "fp-list-input",
    "fp-list-item",
    "fp-list",
    "fp-markdown",
    "fp-mega-menu-bento",
    "fp-mega-menu",
    "fp-menu-bar-item",
    "fp-menu-bar",
    "fp-menu-item",
    "fp-menu-label",
    "fp-menu",
    "fp-meter",
    "fp-mobile-list-row",
    "fp-mobile-nav",
    "fp-momentum-stack",
    "fp-momentum",
    "fp-more-menu",
    "fp-nav-icon",
    "fp-nav-item",
    "fp-number-input",
    "fp-operation",
    "fp-operation-list",
    "fp-option",
    "fp-outline",
    "fp-overflow-list",
    "fp-overlay",
    "fp-page-title",
    "fp-page-button",
    "fp-pagination",
    "fp-pillar-reel",
    "fp-pillar-table-chart",
    "fp-popover",
    "fp-power-search",
    "fp-progress-bar",
    "fp-step",
    "fp-progress-steps",
    "fp-prose",
    "fp-radio",
    "fp-radio-group",
    "fp-sankey-chart",
    "fp-scatter-chart",
    "fp-search-box",
    "fp-select",
    "fp-sensitive-input",
    "fp-share-ring-chart",
    "fp-sidebar-item",
    "fp-sidebar",
    "fp-skeleton",
    "fp-slider",
    "fp-sparkline-chart",
    "fp-spinner",
    "fp-stat-tile",
    "fp-surface",
    "fp-switch",
    "fp-table-head-cell",
    "fp-table-row",
    "fp-table",
    "fp-tab",
    "fp-tabs",
    "fp-text",
    "fp-textarea",
    "fp-thumbnail",
    "fp-time-input",
    "fp-time-series-chart",
    "fp-timer",
    "fp-timestamp",
    "fp-toast",
    "fp-toggle-button",
    "fp-toggle-group",
    "fp-token",
    "fp-tokenizer",
    "fp-tooltip",
    "fp-transfer-list",
    "fp-tree-item",
    "fp-tree-list",
    "fp-treemap-chart",
    "fp-waterfall-chart",
    "fp-zts",
  ]);
});

const BUTTON_ATTRIBUTES = [
  "text",
  "variant",
  "size",
  "type",
  "name",
  "value",
  "icon",
  "trailing",
  "href",
  "disabled",
  "loading",
];

test("fp-button maps static props to attributes with instance properties and events", () => {
  const { decl } = element("fp-button");
  expect(decl.customElement).toBe(true);
  expect((decl.attributes ?? []).map((a) => a.name)).toEqual(BUTTON_ATTRIBUTES);
  expect((decl.events ?? []).map((e) => e.name)).toEqual(["click", "focus", "blur"]);
  expect(publicProperties(decl)).toEqual(
    new Map([
      ["variant", '"primary" | "secondary" | "destructive" | "outline" | "ghost" | "nested"'],
      ["size", '"s" | "m" | "l" | "xl"'],
      ["type", '"button" | "submit" | "reset"'],
      ["name", "string"],
      ["value", "string"],
      ["icon", "string"],
      ["trailing", "string"],
      ["href", "string"],
      ["disabled", "boolean"],
      ["loading", "boolean"],
    ]),
  );
});

test("fp-icon-button maps static props to attributes with instance properties and events", () => {
  const { decl } = element("fp-icon-button");
  expect(decl.customElement).toBe(true);
  expect((decl.attributes ?? []).map((a) => a.name)).toEqual([...BUTTON_ATTRIBUTES, "label"]);
  expect((decl.events ?? []).map((e) => e.name)).toEqual(["click", "focus", "blur"]);
});

test("every element ships a matching custom-element-definition export", () => {
  for (const mod of cem.modules) {
    for (const decl of mod.declarations) {
      if (!decl.tagName) continue;
      const definition = mod.exports?.find(
        (entry) => entry.kind === "custom-element-definition" && entry.name === decl.tagName,
      );
      expect(
        definition,
        `${mod.path}: custom-element-definition for <${decl.tagName}>`,
      ).toBeTruthy();
      expect(definition?.declaration?.name).toBe(decl.name);
    }
  }
});
