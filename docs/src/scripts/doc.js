import { navigate } from "astro:transitions/client";

const root = document.documentElement;

const SLOW = "0.25";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const wideScreen = window.matchMedia("(width > 860px)");

const stored = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const store = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
};

const saved = stored("fp-docs-mode");
let mode = saved === "light" || saved === "dark" ? saved : null;
let slow = stored("fp-docs-speed") === SLOW;

const systemMode = () => (systemDark.matches ? "dark" : "light");
const activeMode = () => mode ?? systemMode();

function applyPreferences() {
  if (mode === null) delete root.dataset.mode;
  else root.dataset.mode = mode;
  if (slow) root.dataset.fpSpeed = SLOW;
  else delete root.dataset.fpSpeed;

  const dark = activeMode() === "dark";
  const label = dark ? "Light mode" : "Dark mode";
  const modeToggle = document.querySelector("[data-mode-toggle]");
  modeToggle?.setAttribute("icon", dark ? "sun" : "moon");
  modeToggle?.setAttribute("label", label);
  document.querySelector("[data-mode-tip]")?.setAttribute("content", label);

  const speedToggle = document.querySelector("[data-speed-toggle]");
  speedToggle?.setAttribute("aria-pressed", String(slow));
  speedToggle?.setAttribute("variant", slow ? "primary" : "secondary");
}

function setNav(open) {
  document.body.toggleAttribute("data-nav-open", open);
  const toggle = document.querySelector("[data-nav-toggle]");
  toggle?.setAttribute("aria-expanded", String(open));
  toggle?.setAttribute("icon", open ? "x" : "list");
}

const navOpen = () => document.body.hasAttribute("data-nav-open");

applyPreferences();
systemDark.addEventListener("change", applyPreferences);
document.addEventListener("astro:before-swap", (event) => {
  if (mode !== null) event.newDocument.documentElement.dataset.mode = mode;
  if (slow) event.newDocument.documentElement.dataset.fpSpeed = SLOW;
});
document.addEventListener("astro:after-swap", () => {
  applyPreferences();
  setNav(false);
});
wideScreen.addEventListener("change", () => setNav(false));

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("[data-nav-toggle]")) {
    setNav(!navOpen());
    return;
  }
  if (navOpen() && (!event.target.closest("#sidebar") || event.target.closest("a[href]"))) {
    setNav(false);
  }
  if (event.target.closest("[data-mode-toggle]")) {
    const target = activeMode() === "dark" ? "light" : "dark";
    mode = target === systemMode() ? null : target;
    store("fp-docs-mode", mode);
    applyPreferences();
  } else if (event.target.closest("[data-speed-toggle]")) {
    slow = !slow;
    store("fp-docs-speed", slow ? SLOW : null);
    applyPreferences();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !navOpen()) return;
  setNav(false);
  document.querySelector("[data-nav-toggle] button")?.focus();
});

const sidebar = document.getElementById("sidebar");

const SCROLL_KEY = "fp-docs-sidebar-scroll";

function restoreSidebarScroll() {
  try {
    const raw = sessionStorage.getItem(SCROLL_KEY);
    if (raw === null) return;
    const position = Number.parseInt(raw, 10);
    if (!Number.isFinite(position)) return;
    for (const el of document.querySelectorAll("[data-sidebar-scroll]")) el.scrollTop = position;
  } catch {}
}

restoreSidebarScroll();
sidebar?.addEventListener(
  "scroll",
  () => {
    try {
      sessionStorage.setItem(SCROLL_KEY, String(sidebar.scrollTop));
    } catch {}
  },
  { passive: true },
);

const palette = () => document.getElementById("docs-search");

document.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("[data-search-open]")) {
    palette()?.show?.();
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    const search = palette();
    if (search?.open) search.close();
    else search?.show?.();
  }
});

document.addEventListener("command-select", (event) => {
  if (event.target === palette()) navigate(event.detail.value);
});

function syncCurrentNav() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  const covers = (href) => {
    const target = href.replace(/\/$/, "") || "/";
    return (
      target === path || (target !== "/" && target !== "/charts" && path.startsWith(`${target}/`))
    );
  };
  for (const item of document.querySelectorAll("#sidebar fp-sidebar-item[href]")) {
    const current = covers(item.getAttribute("href"));
    item.toggleAttribute("current", current);
    const link = item.querySelector("a");
    if (current) link?.setAttribute("aria-current", "page");
    else link?.removeAttribute("aria-current");
  }
}

function mountPage() {
  applyPreferences();
  syncCurrentNav();
  restoreSidebarScroll();
}

mountPage();
document.addEventListener("astro:page-load", mountPage);
