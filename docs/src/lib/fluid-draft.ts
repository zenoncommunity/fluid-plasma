const NS = "http://www.w3.org/2000/svg";
const ARROW_LEN = 7;
const ARROW_HALF = 2.2;
const INSIDE_MIN = 20;
const EXT_GAP = 3;
const EXT_OVER = 5;
const COMPACT_BREAKPOINT = 520;

export interface DeltaState {
  from: number;
  to: number;
  now: number;
  reveal: number;
  opacity: number;
  arrived: boolean;
}

interface HorizontalDimNodes {
  group: SVGGElement;
  extLeft: SVGLineElement;
  extRight: SVGLineElement;
  line: SVGLineElement;
  arrowLeft: SVGPolygonElement;
  arrowRight: SVGPolygonElement;
  text: SVGTextElement | null;
}

interface StepPool {
  main: HorizontalDimNodes;
  deltaGroup: SVGGElement;
  ghost: SVGRectElement;
  deltaDim: HorizontalDimNodes;
}

interface PairPool {
  extLeft: SVGLineElement;
  extRight: SVGLineElement;
  line: SVGLineElement;
  arrowLeft: SVGPolygonElement;
  arrowRight: SVGPolygonElement;
  deltaGroup: SVGGElement;
  ghost: SVGLineElement;
  deltaDim: HorizontalDimNodes;
}

export interface SpecimenDraft {
  root: HTMLElement;
  card: HTMLElement;
  body: HTMLElement;
  items: HTMLElement[];
  svg: SVGSVGElement;
}

export interface StepDraft {
  slot: HTMLElement;
  square: HTMLElement | null;
  svg: SVGSVGElement;
  name: string;
  max: number;
  width: number;
  height: number;
  pool: StepPool | null;
}

export interface PairDraft {
  track: HTMLElement;
  svg: SVGSVGElement;
  name: string;
  min: number;
  max: number;
  width: number;
  height: number;
  pool: PairPool | null;
}

export interface DraftTargets {
  specimens: SpecimenDraft[];
  steps: StepDraft[];
  pairs: PairDraft[];
}

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function setAttrs(node: SVGElement, attrs: Record<string, string | number>): void {
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
}

function square(x: number, y: number, side: number, cls: string): SVGRectElement {
  const size = Math.max(0, side);
  return el("rect", { x, y, width: size, height: size, rx: size / 4, class: cls });
}

function label(x: number, y: number, value: string, kind: "pink" | "delta"): SVGTextElement {
  const text = el("text", { x, y, class: `fs-svg-text fs-svg-text--${kind} fs-svg-text--far` });
  text.textContent = value;
  return text;
}

function fmt(n: number): string {
  return n.toFixed(1);
}

function fmtSigned(delta: number): string {
  const size = Math.abs(delta).toFixed(1);
  return `${delta < 0 && size !== "0.0" ? "\u2212" : "+"}${size}`;
}

function arrowPoints(x: number, y: number, dx: number, dy: number): string {
  const bx = x - dx * ARROW_LEN;
  const by = y - dy * ARROW_LEN;
  const px = -dy * ARROW_HALF;
  const py = dx * ARROW_HALF;
  return `${x},${y} ${bx + px},${by + py} ${bx - px},${by - py}`;
}

function arrowHead(x: number, y: number, dx: number, dy: number, cls: string): SVGPolygonElement {
  return el("polygon", { points: arrowPoints(x, y, dx, dy), class: cls });
}

function createHorizontalDimNodes(
  kind: "blue" | "pink" | "delta" | "muted",
  withText: boolean,
): HorizontalDimNodes {
  const group = el("g", {});
  const extCls = `fs-svg-ext fs-svg-ext--${kind}`;
  const lineCls = `fs-svg-line fs-svg-line--${kind}`;
  const arrowCls = `fs-svg-arrow fs-svg-arrow--${kind}`;
  const extLeft = el("line", { class: extCls });
  const extRight = el("line", { class: extCls });
  const line = el("line", { class: lineCls });
  const arrowLeft = el("polygon", { class: arrowCls });
  const arrowRight = el("polygon", { class: arrowCls });
  group.append(extLeft, extRight, line, arrowLeft, arrowRight);
  const text = withText ? el("text", { class: `fs-svg-text fs-svg-text--${kind}` }) : null;
  if (text) group.append(text);
  return { group, extLeft, extRight, line, arrowLeft, arrowRight, text };
}

function updateHorizontalDimNodes(
  nodes: HorizontalDimNodes,
  x1: number,
  x2: number,
  dimY: number,
  anchorY: number,
  textValue: string,
  minLabelX = 2,
): void {
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const span = right - left;
  const dir = dimY < anchorY ? -1 : 1;
  const extStart = anchorY + dir * EXT_GAP;
  const extEnd = dimY + dir * EXT_OVER;

  setAttrs(nodes.extLeft, { x1: left, y1: extStart, x2: left, y2: extEnd });
  setAttrs(nodes.extRight, { x1: right, y1: extStart, x2: right, y2: extEnd });

  if (span >= INSIDE_MIN) {
    setAttrs(nodes.line, { x1: left + 1, y1: dimY, x2: right - 1, y2: dimY });
    nodes.arrowLeft.setAttribute("points", arrowPoints(left, dimY, -1, 0));
    nodes.arrowRight.setAttribute("points", arrowPoints(right, dimY, 1, 0));
  } else {
    const tail = 10;
    setAttrs(nodes.line, { x1: left - tail, y1: dimY, x2: right + tail, y2: dimY });
    nodes.arrowLeft.setAttribute("points", arrowPoints(left, dimY, 1, 0));
    nodes.arrowRight.setAttribute("points", arrowPoints(right, dimY, -1, 0));
  }

  if (nodes.text) {
    if (textValue) {
      const midX = Math.max(minLabelX, (left + right) / 2);
      const textY = dir < 0 ? dimY - 5 : dimY + 13;
      setAttrs(nodes.text, {
        x: midX,
        y: textY,
        "text-anchor": midX <= minLabelX + 12 ? "start" : "middle",
      });
      nodes.text.textContent = textValue;
      nodes.text.style.display = "";
    } else {
      nodes.text.style.display = "none";
    }
  }
}

function drawHorizontalDim(
  parent: SVGGElement,
  x1: number,
  x2: number,
  dimY: number,
  anchorY: number,
  labelText: string,
  kind: "blue" | "pink" | "delta" | "muted",
  minLabelX = 2,
): void {
  const nodes = createHorizontalDimNodes(kind, Boolean(labelText));
  updateHorizontalDimNodes(nodes, x1, x2, dimY, anchorY, labelText, minLabelX);
  parent.append(nodes.group);
}

function drawVerticalDim(
  parent: SVGGElement,
  y1: number,
  y2: number,
  dimX: number,
  anchorX: number,
  labelText: string,
  kind: "blue" | "pink" | "delta" | "muted",
): void {
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);
  const span = bottom - top;
  const dir = dimX > anchorX ? 1 : -1;
  const extStart = anchorX + dir * EXT_GAP;
  const extEnd = dimX + dir * EXT_OVER;
  const lineCls = `fs-svg-line fs-svg-line--${kind}`;
  const extCls = `fs-svg-ext fs-svg-ext--${kind}`;
  const arrowCls = `fs-svg-arrow fs-svg-arrow--${kind}`;
  const textCls = `fs-svg-text fs-svg-text--${kind}`;

  parent.append(
    el("line", { x1: extStart, y1: top, x2: extEnd, y2: top, class: extCls }),
    el("line", { x1: extStart, y1: bottom, x2: extEnd, y2: bottom, class: extCls }),
  );

  if (span >= INSIDE_MIN) {
    parent.append(
      el("line", { x1: dimX, y1: top + 1, x2: dimX, y2: bottom - 1, class: lineCls }),
      arrowHead(dimX, top, 0, -1, arrowCls),
      arrowHead(dimX, bottom, 0, 1, arrowCls),
    );
  } else {
    const tail = 9;
    parent.append(
      el("line", { x1: dimX, y1: top - tail, x2: dimX, y2: bottom + tail, class: lineCls }),
      arrowHead(dimX, top, 0, 1, arrowCls),
      arrowHead(dimX, bottom, 0, -1, arrowCls),
    );
  }

  if (labelText) {
    const midY = (top + bottom) / 2;
    const textX = dir > 0 ? dimX + 11 : dimX - 5;
    const text = el("text", {
      x: textX,
      y: midY,
      "text-anchor": "middle",
      transform: `rotate(-90 ${textX} ${midY})`,
      class: textCls,
    });
    text.textContent = labelText;
    parent.append(text);
  }
}

export function queryDraftTargets(): DraftTargets {
  const specimens: SpecimenDraft[] = [];
  for (const root of document.querySelectorAll<HTMLElement>("[data-fs-draft-specimen]")) {
    const card = root.querySelector<HTMLElement>(".fs-specimen");
    const body = root.querySelector<HTMLElement>(".fs-specimen-body");
    const svg = root.querySelector<SVGSVGElement>(".fs-draft-svg");
    if (!card || !body || !svg) continue;
    const items = [...body.querySelectorAll<HTMLElement>(":scope > p")];
    specimens.push({ root, card, body, items, svg });
  }

  const steps: StepDraft[] = [];
  for (const slot of document.querySelectorAll<HTMLElement>("[data-fs-draft-step]")) {
    const svg = slot.querySelector<SVGSVGElement>(".fs-draft-svg");
    const squareEl = slot.querySelector<HTMLElement>(".fs-square");
    const name = slot.dataset.fsDraftStep;
    const max = Number(slot.dataset.fsMax ?? 0);
    if (!svg || !name) continue;
    steps.push({ slot, square: squareEl, svg, name, max, width: 0, height: 0, pool: null });
  }

  const pairs: PairDraft[] = [];
  for (const track of document.querySelectorAll<HTMLElement>("[data-fs-draft-pair]")) {
    const svg = track.querySelector<SVGSVGElement>(".fs-draft-svg");
    const name = track.dataset.fsDraftPair;
    const min = Number(track.dataset.fsMin ?? 0);
    const max = Number(track.dataset.fsMax ?? 0);
    if (!svg || !name) continue;
    pairs.push({ track, svg, name, min, max, width: 0, height: 0, pool: null });
  }

  const targets = { specimens, steps, pairs };
  measureDraftTargets(targets);
  return targets;
}

export function measureDraftTargets(targets: DraftTargets): void {
  for (const step of targets.steps) {
    const rect = step.slot.getBoundingClientRect();
    step.width = rect.width;
    step.height = rect.height;
    if (rect.width > 0 && rect.height > 0) {
      step.svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    }
  }
  for (const pair of targets.pairs) {
    const rect = pair.track.getBoundingClientRect();
    pair.width = rect.width;
    pair.height = rect.height;
    if (rect.width > 0 && rect.height > 0) {
      pair.svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
    }
  }
}

export function paintSpecimenDraft(
  spec: SpecimenDraft,
  padNow: number | undefined,
  gapNow: number | undefined,
  padDelta: DeltaState | null,
  gapDelta: DeltaState | null,
): void {
  const rootRect = spec.root.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return;

  const cardRect = spec.card.getBoundingClientRect();
  const bodyRect = spec.body.getBoundingClientRect();
  const itemRects =
    spec.items.length >= 2
      ? [spec.items[0]!.getBoundingClientRect(), spec.items[1]!.getBoundingClientRect()]
      : null;

  const cL = cardRect.left - rootRect.left;
  const cT = cardRect.top - rootRect.top;
  const bL = bodyRect.left - rootRect.left;
  const bT = bodyRect.top - rootRect.top;
  const compact = rootRect.width < COMPACT_BREAKPOINT;

  spec.svg.setAttribute("viewBox", `0 0 ${rootRect.width} ${rootRect.height}`);
  const g = el("g", {});

  const padVal = padNow ?? bL - cL;
  g.append(square(cL, cT, padVal, "fs-svg-square fs-svg-square--blue"));
  drawHorizontalDim(g, cL, bL, cT - 16, cT, fmt(padVal), "blue", 4);

  if (padDelta && padDelta.opacity > 0) {
    const dg = el("g", { opacity: padDelta.opacity });
    dg.append(square(cL, cT, padDelta.to, "fs-svg-ghost"));
    if (!padDelta.arrived) {
      const length = (padDelta.to - padDelta.now) * padDelta.reveal;
      const x1 = cL + padDelta.now;
      const x2 = x1 + length;
      drawHorizontalDim(dg, x1, x2, cT - 38, cT, fmtSigned(padDelta.to - padDelta.now), "delta", 4);
    }
    g.append(dg);
  }

  if (!compact) {
    drawVerticalDim(g, cT, bT, cL - 18, cL, fmt(padVal), "blue");
  }

  if (itemRects) {
    const [r0, r1] = itemRects;
    const gTop = r0!.bottom - rootRect.top;
    const gBot = r1!.top - rootRect.top;
    const gapVal = gapNow ?? gBot - gTop;
    const edge = bL + gapVal;
    const farX = cardRect.right - rootRect.left;
    const midY = (gTop + gBot) / 2;

    g.append(square(bL, gTop, gapVal, "fs-svg-square fs-svg-square--pink"));
    drawVerticalDim(g, gTop, gBot, farX, edge, "", "pink");
    g.append(label(farX + 10, midY + 5, fmt(gapVal), "pink"));

    if (gapDelta && gapDelta.opacity > 0) {
      const dg = el("g", { opacity: gapDelta.opacity });
      dg.append(square(bL, gTop, gapDelta.to, "fs-svg-ghost"));
      if (!gapDelta.arrived) {
        const change = fmtSigned(gapDelta.to - gapDelta.now);
        dg.append(label(farX + 10, midY + 24, change, "delta"));
      }
      g.append(dg);
    }
  }

  spec.svg.replaceChildren(g);
}

function ensureStepPool(step: StepDraft): StepPool {
  if (step.pool) return step.pool;
  const main = createHorizontalDimNodes("blue", true);
  const deltaGroup = el("g", {});
  const ghost = el("rect", { class: "fs-svg-ghost" });
  const deltaDim = createHorizontalDimNodes("delta", true);
  deltaGroup.append(ghost, deltaDim.group);
  step.svg.replaceChildren(main.group, deltaGroup);
  step.pool = { main, deltaGroup, ghost, deltaDim };
  return step.pool;
}

export function paintStepDraft(step: StepDraft, now: number, delta: DeltaState | null): void {
  if (step.square && step.max > 0) {
    step.square.style.transform = `scale(${now / step.max})`;
  }
  if (step.width <= 0 || step.height <= 0) {
    const rect = step.slot.getBoundingClientRect();
    step.width = rect.width;
    step.height = rect.height;
    if (step.width <= 0 || step.height <= 0) return;
    step.svg.setAttribute("viewBox", `0 0 ${step.width} ${step.height}`);
  }

  const h = step.height;
  const sqTop = h - now;
  const pool = ensureStepPool(step);
  updateHorizontalDimNodes(pool.main, 0, now, sqTop - 14, sqTop, fmt(now), 2);

  if (delta && delta.opacity > 0) {
    pool.deltaGroup.style.display = "";
    pool.deltaGroup.setAttribute("opacity", String(delta.opacity));
    const tTop = h - delta.to;
    setAttrs(pool.ghost, {
      x: 0.75,
      y: tTop + 0.75,
      width: Math.max(0, delta.to - 1.5),
      height: Math.max(0, delta.to - 1.5),
    });
    if (!delta.arrived) {
      pool.deltaDim.group.style.display = "";
      const length = (delta.to - delta.now) * delta.reveal;
      const x1 = delta.now;
      const x2 = x1 + length;
      const dimY = Math.max(15, Math.min(sqTop, tTop) - 40);
      const extBase = Math.max(dimY + 8, Math.min(sqTop, tTop) - 24);
      updateHorizontalDimNodes(
        pool.deltaDim,
        x1,
        x2,
        dimY,
        extBase,
        fmtSigned(delta.to - delta.now),
        2,
      );
    } else {
      pool.deltaDim.group.style.display = "none";
    }
  } else {
    pool.deltaGroup.style.display = "none";
  }
}

function ensurePairPool(pair: PairDraft): PairPool {
  if (pair.pool) return pair.pool;
  const extLeft = el("line", {
    x1: 0.5,
    y1: 1,
    x2: 0.5,
    y2: 13,
    class: "fs-svg-ext fs-svg-ext--blue",
  });
  const extRight = el("line", { y1: 1, y2: 13, class: "fs-svg-ext fs-svg-ext--blue" });
  const line = el("line", { y1: 7, y2: 7, class: "fs-svg-line fs-svg-line--blue" });
  const arrowLeft = el("polygon", { class: "fs-svg-arrow fs-svg-arrow--blue" });
  const arrowRight = el("polygon", { class: "fs-svg-arrow fs-svg-arrow--blue" });
  const deltaGroup = el("g", {});
  const ghost = el("line", { y1: 1, y2: 24, class: "fs-svg-ghost" });
  const deltaDim = createHorizontalDimNodes("delta", false);
  deltaGroup.append(ghost, deltaDim.group);
  pair.svg.replaceChildren(extLeft, extRight, line, arrowLeft, arrowRight, deltaGroup);
  pair.pool = { extLeft, extRight, line, arrowLeft, arrowRight, deltaGroup, ghost, deltaDim };
  return pair.pool;
}

export function paintPairDraft(pair: PairDraft, now: number, delta: DeltaState | null): void {
  if (pair.width <= 0 || pair.height <= 0) {
    const rect = pair.track.getBoundingClientRect();
    pair.width = rect.width;
    pair.height = rect.height;
    if (pair.width <= 0 || pair.height <= 0) return;
    pair.svg.setAttribute("viewBox", `0 0 ${pair.width} ${pair.height}`);
  }

  const barY = 7;
  const pool = ensurePairPool(pair);
  setAttrs(pool.extRight, { x1: now, x2: now });

  if (now >= INSIDE_MIN) {
    setAttrs(pool.line, { x1: 1.5, x2: now - 1 });
    pool.arrowLeft.style.display = "";
    pool.arrowLeft.setAttribute("points", arrowPoints(0.5, barY, -1, 0));
    pool.arrowRight.setAttribute("points", arrowPoints(now, barY, 1, 0));
  } else {
    setAttrs(pool.line, { x1: 0.5, x2: now + 10 });
    pool.arrowLeft.style.display = "none";
    pool.arrowRight.setAttribute("points", arrowPoints(now, barY, -1, 0));
  }

  if (delta && delta.opacity > 0) {
    pool.deltaGroup.style.display = "";
    pool.deltaGroup.setAttribute("opacity", String(delta.opacity));
    setAttrs(pool.ghost, { x1: delta.to, x2: delta.to });
    if (!delta.arrived) {
      pool.deltaDim.group.style.display = "";
      const length = (delta.to - delta.now) * delta.reveal;
      const x1 = delta.now;
      const x2 = x1 + length;
      updateHorizontalDimNodes(pool.deltaDim, x1, x2, 20, 12, "", 0);
    } else {
      pool.deltaDim.group.style.display = "none";
    }
  } else {
    pool.deltaGroup.style.display = "none";
  }
}
