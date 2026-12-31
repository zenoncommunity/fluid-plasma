const LOADERS: Record<string, () => Promise<unknown>> = {
  "@color": () => import("@znn/fp-icons/color"),
  "@chips": () => import("@znn/fp/chips"),
  "fp-action-button": () => import("@znn/fp/components/action-button.ts"),
  "fp-amount": () => import("@znn/fp/components/amount.ts"),
  "fp-asset-card": () => import("@znn/fp/components/asset-card.ts"),
  "fp-asset-card-stack": () => import("@znn/fp/components/asset-card.ts"),
  "fp-avatar": () => import("@znn/fp/components/avatar.ts"),
  "fp-avatar-group": () => import("@znn/fp/components/avatar-group.ts"),
  "fp-badge": () => import("@znn/fp/components/badge.ts"),
  "fp-balance-chart": () => import("@znn/fp/components/balance-chart.ts"),
  "fp-banner": () => import("@znn/fp/components/banner.ts"),
  "fp-bar-chart": () => import("@znn/fp/components/bar-chart.ts"),
  "fp-blockquote": () => import("@znn/fp/components/blockquote.ts"),
  "fp-bottom-sheet": () => import("@znn/fp/components/bottom-sheet.ts"),
  "fp-button": () => import("@znn/fp/components/button.ts"),
  "fp-button-group": () => import("@znn/fp/components/button-group.ts"),
  "fp-calendar": () => import("@znn/fp/components/calendar.ts"),
  "fp-calendar-day": () => import("@znn/fp/components/calendar.ts"),
  "fp-card": () => import("@znn/fp/components/card.ts"),
  "fp-carousel": () => import("@znn/fp/components/carousel.ts"),
  "fp-chat-composer": () => import("@znn/fp/components/chat-composer.ts"),
  "fp-chat-message": () => import("@znn/fp/components/chat-message.ts"),
  "fp-chat-message-list": () => import("@znn/fp/components/chat-message-list.ts"),
  "fp-chat-system-message": () => import("@znn/fp/components/chat-system-message.ts"),
  "fp-chat-tool-calls": () => import("@znn/fp/components/chat-tool-calls.ts"),
  "fp-checkbox": () => import("@znn/fp/components/checkbox.ts"),
  "fp-choice-card": () => import("@znn/fp/components/choice-card.ts"),
  "fp-citation": () => import("@znn/fp/components/citation.ts"),
  "fp-city-node-map": () => import("@znn/fp/components/city-node-map.ts"),
  "fp-code": () => import("@znn/fp/components/code.ts"),
  "fp-code-diff": () => import("@znn/fp/components/code-diff.ts"),
  "fp-collapsible": () => import("@znn/fp/components/collapsible.ts"),
  "fp-combobox": () => import("@znn/fp/components/combobox.ts"),
  "fp-command-palette": () => import("@znn/fp/components/command-palette.ts"),
  "fp-comment-pin": () => import("@znn/fp/components/comment-pin.ts"),
  "fp-complex-selector": () => import("@znn/fp/components/complex-selector.ts"),
  "fp-composed-chart": () => import("@znn/fp/components/composed-chart.ts"),
  "fp-context-menu": () => import("@znn/fp/components/context-menu.ts"),
  "fp-copy-text": () => import("@znn/fp/components/copy-text.ts"),
  "fp-country-node-map": () => import("@znn/fp/components/country-node-map.ts"),
  "fp-date-picker": () => import("@znn/fp/components/date-picker.ts"),
  "fp-date-time-input": () => import("@znn/fp/components/date-time-input.ts"),
  "fp-dialog": () => import("@znn/fp/components/dialog.ts"),
  "fp-divider": () => import("@znn/fp/components/divider.ts"),
  "fp-dot": () => import("@znn/fp/components/dot.ts"),
  "fp-drawer": () => import("@znn/fp/components/drawer.ts"),
  "fp-empty": () => import("@znn/fp/components/empty.ts"),
  "fp-epoch-bars-chart": () => import("@znn/fp/components/epoch-bars-chart.ts"),
  "fp-field": () => import("@znn/fp/components/field.ts"),
  "fp-file-input": () => import("@znn/fp/components/file-input.ts"),
  "fp-footer": () => import("@znn/fp/components/footer.ts"),
  "fp-freshness-line": () => import("@znn/fp/components/freshness-line.ts"),
  "fp-header": () => import("@znn/fp/components/header.ts"),
  "fp-heatmap-chart": () => import("@znn/fp/components/heatmap-chart.ts"),
  "fp-holder-bubble-map": () => import("@znn/fp/components/holder-bubble-map.ts"),
  "fp-holders-treemap-chart": () => import("@znn/fp/components/holders-treemap-chart.ts"),
  "fp-hourly-bars-chart": () => import("@znn/fp/components/hourly-bars-chart.ts"),
  "fp-hover-card": () => import("@znn/fp/components/hover-card.ts"),
  "fp-info-tip": () => import("@znn/fp/components/info-tip.ts"),
  "fp-input": () => import("@znn/fp/components/input.ts"),
  "fp-input-group": () => import("@znn/fp/components/input-group.ts"),
  "fp-key-value-list": () => import("@znn/fp/components/key-value-list.ts"),
  "fp-key-value-row": () => import("@znn/fp/components/key-value-list.ts"),
  "fp-label": () => import("@znn/fp/components/label.ts"),
  "fp-lightbox": () => import("@znn/fp/components/lightbox.ts"),
  "fp-link": () => import("@znn/fp/components/link.ts"),
  "fp-liquid-line-chart": () => import("@znn/fp/components/liquid-line-chart.ts"),
  "fp-list": () => import("@znn/fp/components/list.ts"),
  "fp-list-input": () => import("@znn/fp/components/list-input.ts"),
  "fp-list-item": () => import("@znn/fp/components/list.ts"),
  "fp-markdown": () => import("@znn/fp/components/markdown.ts"),
  "fp-mega-menu": () => import("@znn/fp/components/mega-menu.ts"),
  "fp-mega-menu-bento": () => import("@znn/fp/components/mega-menu-bento.ts"),
  "fp-menu": () => import("@znn/fp/components/menu.ts"),
  "fp-menu-bar": () => import("@znn/fp/components/menu-bar.ts"),
  "fp-menu-bar-item": () => import("@znn/fp/components/menu-bar.ts"),
  "fp-menu-item": () => import("@znn/fp/components/menu.ts"),
  "fp-menu-label": () => import("@znn/fp/components/menu.ts"),
  "fp-meter": () => import("@znn/fp/components/meter.ts"),
  "fp-mobile-list-row": () => import("@znn/fp/components/mobile-list-row.ts"),
  "fp-mobile-nav": () => import("@znn/fp/components/mobile-nav.ts"),
  "fp-momentum": () => import("@znn/fp/components/momentum.ts"),
  "fp-momentum-stack": () => import("@znn/fp/components/momentum-stack.ts"),
  "fp-more-menu": () => import("@znn/fp/components/more-menu.ts"),
  "fp-nav-icon": () => import("@znn/fp/components/nav-icon.ts"),
  "fp-nav-item": () => import("@znn/fp/components/nav-item.ts"),
  "fp-number-input": () => import("@znn/fp/components/number-input.ts"),
  "fp-operation": () => import("@znn/fp/components/operation-list.ts"),
  "fp-operation-list": () => import("@znn/fp/components/operation-list.ts"),
  "fp-option": () => import("@znn/fp/components/option.ts"),
  "fp-overflow-list": () => import("@znn/fp/components/overflow-list.ts"),
  "fp-overlay": () => import("@znn/fp/components/overlay.ts"),
  "fp-page-button": () => import("@znn/fp/components/pagination.ts"),
  "fp-pagination": () => import("@znn/fp/components/pagination.ts"),
  "fp-pillar-reel": () => import("@znn/fp/components/pillar-reel.ts"),
  "fp-pillar-table-chart": () => import("@znn/fp/components/pillar-table-chart.ts"),
  "fp-popover": () => import("@znn/fp/components/popover.ts"),
  "fp-power-search": () => import("@znn/fp/components/power-search.ts"),
  "fp-progress-bar": () => import("@znn/fp/components/progress-bar.ts"),
  "fp-progress-steps": () => import("@znn/fp/components/progress-steps.ts"),
  "fp-prose": () => import("@znn/fp/components/prose.ts"),
  "fp-radio": () => import("@znn/fp/components/radio.ts"),
  "fp-radio-group": () => import("@znn/fp/components/radio.ts"),
  "fp-sankey-chart": () => import("@znn/fp/components/sankey-chart.ts"),
  "fp-scatter-chart": () => import("@znn/fp/components/scatter-chart.ts"),
  "fp-search-box": () => import("@znn/fp/components/search-box.ts"),
  "fp-select": () => import("@znn/fp/components/select.ts"),
  "fp-selectable-card-group": () => import("@znn/fp/components/choice-card.ts"),
  "fp-sensitive-input": () => import("@znn/fp/components/sensitive-input.ts"),
  "fp-share-ring-chart": () => import("@znn/fp/components/share-ring-chart.ts"),
  "fp-skeleton": () => import("@znn/fp/components/skeleton.ts"),
  "fp-slider": () => import("@znn/fp/components/slider.ts"),
  "fp-sparkline-chart": () => import("@znn/fp/components/sparkline-chart.ts"),
  "fp-spinner": () => import("@znn/fp/components/spinner.ts"),
  "fp-stat-tile": () => import("@znn/fp/components/stat-tile.ts"),
  "fp-step": () => import("@znn/fp/components/progress-steps.ts"),
  "fp-surface": () => import("@znn/fp/components/surface.ts"),
  "fp-switch": () => import("@znn/fp/components/switch.ts"),
  "fp-tab": () => import("@znn/fp/components/tabs.ts"),
  "fp-table": () => import("@znn/fp/components/table.ts"),
  "fp-table-head-cell": () => import("@znn/fp/components/table.ts"),
  "fp-table-row": () => import("@znn/fp/components/table.ts"),
  "fp-tabs": () => import("@znn/fp/components/tabs.ts"),
  "fp-text": () => import("@znn/fp/components/text.ts"),
  "fp-textarea": () => import("@znn/fp/components/textarea.ts"),
  "fp-thumbnail": () => import("@znn/fp/components/thumbnail.ts"),
  "fp-time-input": () => import("@znn/fp/components/time-input.ts"),
  "fp-time-series-chart": () => import("@znn/fp/components/time-series-chart.ts"),
  "fp-timer": () => import("@znn/fp/components/timer.ts"),
  "fp-timestamp": () => import("@znn/fp/components/timestamp.ts"),
  "fp-toast": () => import("@znn/fp/components/toast.ts"),
  "fp-toggle-button": () => import("@znn/fp/components/toggle-group.ts"),
  "fp-toggle-group": () => import("@znn/fp/components/toggle-group.ts"),
  "fp-token": () => import("@znn/fp/components/tokenizer.ts"),
  "fp-tokenizer": () => import("@znn/fp/components/tokenizer.ts"),
  "fp-transfer-list": () => import("@znn/fp/components/transfer-list.ts"),
  "fp-tree-item": () => import("@znn/fp/components/tree-list.ts"),
  "fp-tree-list": () => import("@znn/fp/components/tree-list.ts"),
  "fp-treemap-chart": () => import("@znn/fp/components/treemap-chart.ts"),
  "fp-waterfall-chart": () => import("@znn/fp/components/waterfall-chart.ts"),
  "fp-zts": () => import("@znn/fp/components/zts.ts"),
};

const GROUP_ICONS: Record<string, string> = {
  "Get started": "fluid-plasma",
  Foundations: "fp-layers",
  Charts: "fp-bar-chart",
  Tokens: "fp-swatches",
  Actions: "fp-cursor-click",
  Inputs: "fp-text-field",
  "Date and time": "fp-calendar",
  Selection: "fp-checkbox",
  Navigation: "fp-compass",
  "Page structure": "fp-page-layout",
  Overlays: "fp-windows",
  "Feedback and status": "fp-bell",
  Containers: "fp-cube",
  Data: "fp-database",
  Content: "fp-article",
  Chat: "zenon-chat",
  "Network of Momentum": "zenon-momentum",
  Icons: "fp-shapes",
};

const loaded = new Map<string, Promise<unknown>>();

function loadKey(key: string): Promise<unknown> | null {
  const loader = LOADERS[key];
  if (!loader) return null;
  let pending = loaded.get(key);
  if (!pending) {
    pending = loader();
    loaded.set(key, pending);
  }
  return pending;
}

export async function ensureComponents(doc: Document = document): Promise<void> {
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="fp-needs"]');
  const keys = meta?.content ? meta.content.split(" ").filter(Boolean) : [];
  const tasks: Promise<unknown>[] = [];
  for (const key of keys) {
    const task = loadKey(key);
    if (task) tasks.push(task);
  }
  if (tasks.length) await Promise.all(tasks);
}

type SearchPalette = HTMLElement & {
  open?: boolean;
  show?: () => void;
  close?: () => void;
};

let searchReady: Promise<SearchPalette | null> | null = null;
let searchBound = false;

function prepareSearch(): Promise<SearchPalette | null> {
  searchReady ??= (async () => {
    const [, nav] = await Promise.all([loadKey("fp-command-palette"), import("../data/nav.js")]);
    await customElements.whenDefined("fp-command-palette");
    const palette = document.getElementById("docs-search") as SearchPalette | null;
    if (!palette) return null;
    if (!palette.hasAttribute("data-search-populated")) {
      const grouped = new Map<string, typeof nav.searchIndex>();
      for (const entry of nav.searchIndex) {
        let list = grouped.get(entry.group);
        if (!list) {
          list = [];
          grouped.set(entry.group, list);
        }
        list.push(entry);
      }
      const fragment = document.createDocumentFragment();
      for (const [label, entries] of grouped) {
        const heading = document.createElement("fp-menu-label");
        heading.textContent = label;
        fragment.append(heading);
        const icon = GROUP_ICONS[label];
        for (const entry of entries) {
          const item = document.createElement("fp-menu-item");
          if (icon) item.setAttribute("icon", icon);
          item.setAttribute("value", entry.path);
          item.dataset.keywords = `${entry.desc} ${entry.group}`;
          item.textContent = entry.label;
          fragment.append(item);
        }
      }
      palette.append(fragment);
      palette.setAttribute("data-search-populated", "");
    }
    return palette;
  })();
  return searchReady;
}

async function openSearch(): Promise<void> {
  const palette = await prepareSearch();
  palette?.show?.();
}

function isSearchReady(): boolean {
  const palette = document.getElementById("docs-search");
  return Boolean(
    palette?.hasAttribute("data-search-populated") && customElements.get("fp-command-palette"),
  );
}

export function initSearchPalette(): void {
  if (searchBound) return;
  searchBound = true;
  document.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-search-open]")) return;
      if (isSearchReady()) return;
      event.stopImmediatePropagation();
      void openSearch();
    },
    { capture: true },
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (isSearchReady()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void openSearch();
    },
    { capture: true },
  );
}
