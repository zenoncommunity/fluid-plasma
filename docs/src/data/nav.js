const link = (path, label, desc) => ({ path, label, desc });

export const chartGroups = [
  {
    slug: "time",
    label: "Change over time",
    links: [
      link(
        "/charts/balance",
        "Balance history",
        "Tracks an account’s ZNN and QSR balances over time.",
      ),
      link(
        "/charts/epochs",
        "Momentums per epoch",
        "Compares the momentums a pillar produced in each epoch.",
      ),
      link(
        "/charts/hourly",
        "Account blocks per hour",
        "Shows when the network was busiest in the last 24 hours.",
      ),
      link(
        "/charts/composed",
        "Bars and line",
        "Compares transaction counts with the volume of one token.",
      ),
      link("/charts/heatmap", "Heatmap", "Shows patterns in daily activity across a year."),
      link("/charts/liquid", "Liquid line", "Traces daily account block counts for each token."),
    ],
  },
  {
    slug: "shares",
    label: "Shares and flows",
    links: [
      link("/charts/rings", "Share rings", "Shows the share of ZNN staked and QSR fused."),
      link("/charts/treemap", "Treemap", "Compares the shares of groups and their members."),
      link(
        "/charts/holders",
        "Holders treemap",
        "Shows how much of a token’s supply each holder owns.",
      ),
      link(
        "/charts/bubbles",
        "Holder bubble map",
        "Shows transfers between holders and the size of their balances.",
      ),
      link(
        "/charts/waterfall",
        "Waterfall",
        "Shows how minting and burning change the supply of a token.",
      ),
      link(
        "/charts/sankey",
        "Sankey",
        "Traces tokens from source chains through a bridge to accounts.",
      ),
    ],
  },
  {
    slug: "comparison",
    label: "Tables and comparisons",
    links: [
      link(
        "/charts/table",
        "Pillar table bars",
        "Compares delegated weight and production across pillars.",
      ),
      link(
        "/charts/sparkline",
        "Sparkline",
        "Fits a month of daily token volume into a table row.",
      ),
      link(
        "/charts/scatter",
        "Scatter",
        "Plots pillar returns against weight, delegators or momentums.",
      ),
    ],
  },
  {
    slug: "location",
    label: "Location",
    links: [
      link(
        "/charts/countries",
        "Node map by country",
        "Compares public node counts across countries.",
      ),
      link(
        "/charts/cities",
        "Node map by city",
        "Shows where public nodes cluster within a country.",
      ),
    ],
  },
];
export const chartLinks = chartGroups.flatMap((group) => group.links);
export const groups = [
  {
    label: "Get started",
    links: [
      link("/", "Overview", "What Fluid Plasma is and every component at a glance."),
      link("/patterns", "Patterns", "Full-width layouts and multi-component compositions."),
      link("/installation", "Installation", "Add the styles and components to a project."),
      link("/cli", "fp CLI", "Copy components into your project as owned source."),
      link("/changelog", "Changelog", "What changed, release by release."),
    ],
  },
  {
    label: "Foundations",
    links: [
      link(
        "/foundations/fluidity",
        "Fluidity",
        "Type and space that scale with the viewport, and fusing shapes.",
      ),
      link("/foundations/theming", "Theming", "Light and dark modes, and overriding tokens."),
      link("/foundations/iconography", "Iconography", "The icon set, sizes, color and meaning."),
      link(
        "/foundations/accessibility",
        "Accessibility",
        "Keyboard, focus, contrast and naming rules every component follows.",
      ),
    ],
  },
  {
    label: "Tokens",
    links: [
      link("/tokens/colors", "Color", "Neutral ramp, surfaces, text, borders and status colors."),
      link("/tokens/typography", "Typography", "Fluid type scale, roles, weights and fonts."),
      link("/tokens/spacing", "Spacing", "Fluid space scale and one-up pairs."),
      link("/tokens/radius", "Radius", "Corner radii for controls, containers and pills."),
      link("/tokens/shadow", "Elevation", "Shadows paired with each surface level."),
      link("/tokens/motion", "Motion", "Durations, easings and reduced motion."),
    ],
  },
  {
    label: "Components",
    links: [],
    subgroups: [
      {
        label: "Actions",
        links: [
          link("/components/button", "Button", "Starts an action or submits a form."),
          link(
            "/components/icon-button",
            "Icon button",
            "A circular button that shows only an icon.",
          ),
          link("/components/copy-text", "Copy text", "A value with a control that copies it."),
          link("/components/action-button", "Action button", "The one action of a view."),
          link("/components/button-group", "Button group", "Related actions as one control."),
          link("/components/toggle-button", "Toggle button", "A button that stays on."),
          link("/components/toggle-group", "Toggle group", "One or several of a few options."),
        ],
      },
      {
        label: "Inputs",
        links: [
          link("/components/input", "Input", "Single-line text entry with label and help."),
          link("/components/textarea", "Textarea", "Multi-line text entry."),
          link("/components/search-box", "Search box", "A search field with a clear button."),
          link("/components/field", "Field", "Label and help text around any control."),
          link("/components/label", "Label", "Names a form control."),
          link("/components/input-group", "Input group", "Fields and buttons joined in a row."),
          link("/components/select", "Select", "Picks one or more options from a list."),
          link("/components/sensitive-input", "Sensitive input", "A masked secret."),
          link("/components/number-input", "Number input", "An amount with steppers."),
          link("/components/file-input", "File input", "Browse or drop a file."),
          link("/components/combobox", "Combobox", "Type to filter, then pick."),
          link("/components/slider", "Slider", "A value or range along a line."),
          link("/components/list-input", "List input", "Several records of one kind."),
          link("/components/token", "Token", "A removable value."),
          link("/components/tokenizer", "Tokenizer", "Typed values as tokens."),
          link("/components/complex-selector", "Complex selector", "One choice made of parts."),
          link("/components/transfer-list", "Transfer list", "What shows, from two lists."),
          link("/components/power-search", "Power search", "Search built from filters."),
        ],
      },
      {
        label: "Date and time",
        links: [
          link("/components/calendar", "Calendar", "A month to pick from."),
          link("/components/date-picker", "Date picker", "A day or a range."),
          link("/components/time-input", "Time input", "A time of day."),
          link("/components/date-time-input", "Date time input", "A date and a time."),
          link("/components/timestamp", "Timestamp", "When something happened."),
          link("/components/timer", "Timer", "Time counting up or down."),
        ],
      },
      {
        label: "Selection",
        links: [
          link("/components/checkbox", "Checkbox", "Turns an option on or off in a set."),
          link("/components/radio", "Radio", "Picks exactly one option from a set."),
          link("/components/switch", "Switch", "Toggles a setting that applies at once."),
          link("/components/choice-card", "Choice card", "A card that is one choice."),
          link(
            "/components/selectable-card-group",
            "Selectable card group",
            "Cards under one question.",
          ),
        ],
      },
      {
        label: "Navigation",
        links: [
          link("/components/link", "Link", "Takes the reader to another page or place."),
          link("/components/breadcrumbs", "Breadcrumbs", "Shows where a page sits."),
          link("/components/tabs", "Tabs", "Switches between views or pages."),
          link("/components/sidebar", "Sidebar", "A panel of grouped navigation links."),
          link("/components/nav-item", "Nav item", "One destination in a navigation bar."),
          link("/components/nav-icon", "Nav icon", "A round icon tile for a destination."),
          link("/components/menu-bar", "Menu bar", "A short bar of icon controls."),
          link("/components/tree-list", "Tree list", "Browses nested things."),
          link("/components/mega-menu", "Mega menu", "A wide panel of described links."),
          link("/components/mega-menu-bento", "Mega menu bento", "A mega menu with accent cards."),
          link("/components/mobile-nav", "Mobile nav", "The drawer of a small screen."),
          link("/components/outline", "Outline", "A table of contents that follows the reader."),
          link("/components/pagination", "Pagination", "Moves through pages of results."),
        ],
      },
      {
        label: "Page structure",
        links: [
          link("/components/header", "Header", "The top bar with brand, navigation and actions."),
          link("/components/page-title", "Page title", "The heading block of a page."),
          link("/components/divider", "Divider", "A hairline that separates content."),
          link("/components/footer", "Footer", "Closes a page with its links and source."),
        ],
      },
      {
        label: "Overlays",
        links: [
          link("/components/toast", "Toast", "Reports what just happened."),
          link("/components/tooltip", "Tooltip", "A short hint on hover or focus."),
          link("/components/info-tip", "Info tip", "A note behind a small button."),
          link("/components/popover", "Popover", "A panel anchored to its control."),
          link("/components/hover-card", "Hover card", "A preview of what a link points to."),
          link("/components/menu", "Menu", "A list of actions."),
          link("/components/context-menu", "Context menu", "Actions where the reader points."),
          link("/components/more-menu", "More menu", "Secondary actions behind three dots."),
          link("/components/command-palette", "Command palette", "Search pages and actions."),
          link("/components/dialog", "Dialog", "A decision or a short form."),
          link("/components/drawer", "Drawer", "A sheet from the side."),
          link("/components/bottom-sheet", "Bottom sheet", "A sheet from the bottom."),
          link("/components/lightbox", "Lightbox", "Pictures at full size."),
          link("/components/overlay", "Overlay", "A scrim over a picture."),
        ],
      },
      {
        label: "Feedback and status",
        links: [
          link("/components/badge", "Badge", "A short status or count."),
          link("/components/dot", "Dot", "Says that something is new."),
          link("/components/banner", "Banner", "A message that stays with the page."),
          link("/components/empty", "Empty", "Says why a region has nothing in it."),
          link("/components/freshness-line", "Freshness line", "Says how current the data is."),
          link("/components/meter", "Meter", "A reading within a known range."),
          link("/components/progress-bar", "Progress bar", "How far a task has run."),
          link("/components/progress-steps", "Progress steps", "The stages of a task."),
          link("/components/skeleton", "Skeleton", "Holds the shape of loading content."),
          link("/components/spinner", "Spinner", "Shows that work is in progress."),
        ],
      },
      {
        label: "Containers",
        links: [
          link("/components/card", "Card", "A panel with media, header and actions."),
          link("/components/surface", "Surface", "A panel at a chosen elevation."),
          link("/components/asset-card", "Asset card", "A balance, alone or stacked."),
          link("/components/collapsible", "Collapsible", "Detail under a heading."),
          link("/components/carousel", "Carousel", "Cards to step through."),
        ],
      },
      {
        label: "Data",
        links: [
          link("/components/bar-chart", "Bar chart", "Amounts by category."),
          link("/components/time-series-chart", "Time series chart", "Values over time."),
          link("/components/table", "Table", "Rows and columns with sorting and selection."),
          link("/components/key-value-list", "Key value list", "Terms and their values."),
          link("/components/stat-tile", "Stat tile", "One headline number and its change."),
          link("/components/amount", "Amount", "A token amount or name."),
          link("/components/list", "List", "Rows of related items."),
          link(
            "/components/overflow-list",
            "Overflow list",
            "A line that folds what does not fit.",
          ),
          link(
            "/components/mobile-list-row",
            "Mobile list row",
            "A transaction on a narrow screen.",
          ),
          link("/components/operation-list", "Operation list", "Methods to pick from."),
        ],
      },
      {
        label: "Content",
        links: [
          link("/components/text", "Text", "Type roles, tones and weights."),
          link("/components/prose", "Prose", "Styles long-form HTML such as articles."),
          link("/components/code", "Code", "A block or inline snippet with syntax highlighting."),
          link("/components/avatar", "Avatar", "A picture or initials for a person or entity."),
          link("/components/markdown", "Markdown", "Text from people and models."),
          link("/components/blockquote", "Blockquote", "Words from somewhere else."),
          link("/components/code-diff", "Code diff", "What changed, line by line."),
          link("/components/kbd", "Keyboard key", "The keys of a shortcut."),
          link("/components/citation", "Citation", "Where a claim came from."),
          link("/components/avatar-group", "Avatar group", "Who is involved."),
          link("/components/thumbnail", "Thumbnail", "A preview that opens."),
        ],
      },
      {
        label: "Chat",
        links: [
          link("/components/chat-composer", "Chat composer", "Write and send a message."),
          link("/components/chat-message", "Chat message", "One turn in a conversation."),
          link("/components/chat-message-list", "Chat message list", "A scrolling conversation."),
          link("/components/chat-system-message", "Chat system message", "Events nobody typed."),
          link("/components/chat-tool-calls", "Chat tool calls", "What an assistant did."),
          link("/components/comment-pin", "Comment pin", "A discussion on a spot."),
        ],
      },
      {
        label: "Network of Momentum",
        links: [
          link("/components/momentum", "Momentum", "Momentums, anchors, contracts and links."),
          link("/components/momentum-stack", "Momentum stack", "A momentum with its layers."),
          link("/components/pillar-reel", "Pillar reel", "The pillar producing now."),
          link("/components/zts", "Token mark", "ZNN, QSR and other Zenon tokens."),
        ],
      },
      {
        label: "Icons",
        links: [link("/components/icon", "Icon", "Phosphor icons as inline SVG.")],
      },
    ],
  },
  {
    label: "Charts",
    links: [link("/charts", "All charts", "Browse charts by task."), ...chartLinks],
  },
];

export const allRoutes = groups.flatMap((group) => [
  ...group.links.map((route) => ({ ...route, group: group.label })),
  ...(group.subgroups ?? []).flatMap((sub) =>
    sub.links.map((route) => ({ ...route, group: sub.label })),
  ),
]);

export const groupSlug = (label) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const componentGroups = groups
  .find((group) => group.label === "Components")
  .subgroups.map((sub) => ({ ...sub, slug: groupSlug(sub.label) }));

export const sectionOf = (path) =>
  componentGroups.find((group) => group.links.some((route) => route.path === path))?.label;

export const sectionGroupOf = (path) =>
  componentGroups.find((group) => group.links.some((route) => route.path === path));

export const searchIndex = allRoutes.map(({ path, label, desc, group }) => ({
  path,
  label,
  desc,
  group,
}));
