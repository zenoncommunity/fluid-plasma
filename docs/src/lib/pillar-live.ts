const MOMENTUM = 10;
const ROLL_TICKS = 2;

interface Run {
  written: string;
  rolling: number;
  stopped: boolean;
}

const runs = new WeakMap<Element, Run>();
const visible = new Set<Element>();
const observed = new WeakSet<Element>();

const observer =
  typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
      })
    : null;

const read = (reel: Element): string =>
  ["current", "remaining", "rolling"].map((name) => reel.getAttribute(name)).join("|");

function step(reel: Element): void {
  const run = runs.get(reel) ?? { written: read(reel), rolling: 0, stopped: false };
  runs.set(reel, run);
  run.stopped ||= run.written !== read(reel);
  if (run.stopped) return;
  const count = JSON.parse(reel.getAttribute("pillars") ?? "[]").length;
  const remaining = Number(reel.getAttribute("remaining"));
  if (run.rolling > 0) {
    run.rolling -= 1;
    if (run.rolling === 0) {
      reel.setAttribute("current", String((Number(reel.getAttribute("current")) + 1) % count));
      reel.setAttribute("remaining", String(MOMENTUM));
      reel.removeAttribute("rolling");
    }
  } else if (remaining > 1) {
    reel.setAttribute("remaining", String(remaining - 1));
  } else {
    run.rolling = ROLL_TICKS;
    reel.setAttribute("remaining", "");
    reel.setAttribute("rolling", "");
  }
  run.written = read(reel);
}

function trackReels(): void {
  for (const reel of visible) {
    if (!reel.isConnected) visible.delete(reel);
  }
  if (!observer) return;
  for (const reel of document.querySelectorAll("fp-pillar-reel[data-live]")) {
    if (observed.has(reel)) continue;
    observed.add(reel);
    observer.observe(reel);
  }
}

trackReels();
document.addEventListener("astro:page-load", trackReels);

window.setInterval(() => {
  if (document.hidden) return;
  trackReels();
  const targets = observer ? visible : document.querySelectorAll("fp-pillar-reel[data-live]");
  for (const reel of targets) {
    if (reel.isConnected) step(reel);
  }
}, 1000);
