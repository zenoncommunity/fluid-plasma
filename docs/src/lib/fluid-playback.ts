import {
  measureDraftTargets,
  paintPairDraft,
  paintSpecimenDraft,
  paintStepDraft,
  queryDraftTargets,
  type DeltaState,
  type DraftTargets,
} from "./fluid-draft.ts";

export type Sizes = Map<string, number>;

export interface MeasureTargets {
  deltas: readonly { el: HTMLElement; name: string }[];
  draft: DraftTargets;
}

export interface Frame {
  shown: Sizes;
  reveal: number;
  opacity: number;
  done: boolean;
  moving: boolean;
}

const HOLD = 200;
const DRAW = 450;
const DRAW_LINE = 280;
const MOVE = 1200;
const REST = 350;
const FADE = 300;
const VISIBLE = 0.05;

const arrived = (target: number, now: number): boolean => Math.abs(target - now) < VISIBLE;

const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const unit = (t: number): number => Math.max(0, Math.min(1, t));

export function differs(from: Sizes, to: Sizes): boolean {
  for (const [name, size] of to) {
    if (Math.abs(size - (from.get(name) ?? size)) >= VISIBLE) return true;
  }
  return false;
}

export function frameAt(from: Sizes, to: Sizes, elapsed: number, out: Sizes = new Map()): Frame {
  const drawing = elapsed - HOLD;
  const moved = drawing - DRAW;
  const fading = moved - MOVE - REST;
  const progress = easeInOut(unit(moved / MOVE));
  out.clear();
  for (const [name, size] of to) {
    const start = from.get(name) ?? size;
    out.set(name, start + (size - start) * progress);
  }
  return {
    shown: out,
    reveal: easeOut(unit(drawing / DRAW_LINE)),
    opacity: drawing < 0 ? 0 : 1 - unit(fading / FADE),
    done: fading >= FADE,
    moving: moved > 0 && moved < MOVE,
  };
}

export function formatDelta(delta: number): string {
  const size = Math.abs(delta).toFixed(1);
  return `${delta < 0 && size !== "0.0" ? "\u2212" : "+"}${size}px`;
}

export function queryMeasureTargets(): MeasureTargets {
  const deltas = [...document.querySelectorAll<HTMLElement>("[data-fs-delta]")].map((el) => ({
    el,
    name: el.dataset.fsDelta!,
  }));
  const draft = queryDraftTargets();
  return { deltas, draft };
}

function deltaFor(
  name: string,
  from: Sizes,
  to: Sizes,
  shown: Sizes,
  reveal: number,
  opacity: number,
): DeltaState | null {
  const target = to.get(name);
  const start = from.get(name);
  const now = shown.get(name);
  if (
    opacity <= 0 ||
    target == null ||
    start == null ||
    now == null ||
    Math.abs(target - start) < VISIBLE
  ) {
    return null;
  }
  return {
    from: start,
    to: target,
    now,
    reveal,
    opacity,
    arrived: arrived(target, now),
  };
}

export function paintDrafts(shown: Sizes, targets?: MeasureTargets): void {
  const { draft } = targets ?? queryMeasureTargets();
  for (const spec of draft.specimens) {
    paintSpecimenDraft(spec, shown.get("--fp-space-l-xl"), shown.get("--fp-space-s-m"), null, null);
  }
  for (const step of draft.steps) {
    const now = shown.get(step.name);
    if (now != null) paintStepDraft(step, now, null);
  }
  for (const pair of draft.pairs) {
    const now = shown.get(pair.name);
    if (now != null) paintPairDraft(pair, now, null);
  }
}

export function paintMeasures(
  from: Sizes,
  to: Sizes,
  shown: Sizes,
  reveal: number,
  opacity: number,
  targets?: MeasureTargets,
): void {
  const resolved = targets ?? queryMeasureTargets();
  const { deltas, draft } = resolved;
  const opacityStr = String(opacity);

  for (const spec of draft.specimens) {
    paintSpecimenDraft(
      spec,
      shown.get("--fp-space-l-xl"),
      shown.get("--fp-space-s-m"),
      deltaFor("--fp-space-l-xl", from, to, shown, reveal, opacity),
      deltaFor("--fp-space-s-m", from, to, shown, reveal, opacity),
    );
  }
  for (const step of draft.steps) {
    const now = shown.get(step.name);
    if (now != null) {
      paintStepDraft(step, now, deltaFor(step.name, from, to, shown, reveal, opacity));
    }
  }
  for (const pair of draft.pairs) {
    const now = shown.get(pair.name);
    if (now != null) {
      paintPairDraft(pair, now, deltaFor(pair.name, from, to, shown, reveal, opacity));
    }
  }

  for (const { el, name } of deltas) {
    const target = to.get(name);
    const start = from.get(name);
    const now = shown.get(name);
    const on =
      opacity > 0 &&
      target != null &&
      start != null &&
      now != null &&
      Math.abs(target - start) >= VISIBLE &&
      !arrived(target, now);
    const nextText = on ? formatDelta(target - now) : "";
    if (el.textContent !== nextText) el.textContent = nextText;
    if (el.style.opacity !== opacityStr) el.style.opacity = opacityStr;
  }
}

export function refreshMeasureTargets(targets: MeasureTargets): void {
  measureDraftTargets(targets.draft);
}

export function clearMeasures(targets?: MeasureTargets): void {
  const { deltas } = targets ?? queryMeasureTargets();
  for (const { el } of deltas) el.textContent = "";
}
