import { prefersReducedMotion } from "./motion/motion-env.ts";

export const SPRING_EASING = "cubic-bezier(.3, 1.45, .5, 1)";

export function animateNode(
  node: Element,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
): Animation | null {
  return prefersReducedMotion() ? null : node.animate(frames, options);
}

/** Applies `change`, then slides everything that stayed from where it was. */
export function flowParts(nodes: () => Element[], change: () => void): void {
  if (prefersReducedMotion()) {
    change();
    return;
  }
  const before = new Map(nodes().map((node) => [node, node.getBoundingClientRect()]));
  change();
  for (const [node, was] of before) {
    if (!node.isConnected) continue;
    const now = node.getBoundingClientRect();
    const dx = was.left - now.left;
    const dy = was.top - now.top;
    if (dx || dy) {
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 320,
        easing: SPRING_EASING,
      });
    }
  }
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** The index of the row a pointer at `y` sits over. */
export function rowAt(rows: Element[], y: number): number {
  let index = 0;
  for (const row of rows) {
    const box = row.getBoundingClientRect();
    if (y > box.top + box.height / 2) index += 1;
  }
  return Math.min(index, rows.length - 1);
}
