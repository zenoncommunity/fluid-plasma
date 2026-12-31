const SVG_NS = "http://www.w3.org/2000/svg";
const NECK = 18;
const CELL = 2;
const RING = 2.5;

const COLORS = {
  accent: {
    input: "var(--fp-orbit-2)",
    button: "var(--fp-accent)",
    text: "var(--fp-text-inverse)",
    strokeInput: "var(--fp-border-default)",
    strokeButton: "var(--fp-accent)",
    seam: 3,
  },
  soft: {
    input: "var(--fp-orbit-2)",
    button: "var(--fp-accent-tint)",
    text: "var(--fp-accent)",
    strokeInput: "var(--fp-border-default)",
    strokeButton: "var(--fp-border-default)",
    seam: 14,
  },
  same: {
    input: "var(--fp-orbit-2)",
    button: "var(--fp-orbit-2)",
    text: "var(--fp-accent)",
    strokeInput: "var(--fp-border-default)",
    strokeButton: "var(--fp-border-default)",
    seam: 0,
  },
};

let uid = 0;

function motionMilliseconds(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const number = Number.parseFloat(value);
  if (!Number.isFinite(number)) return fallback;
  return value.endsWith("ms") ? number : number * 1000;
}

function createDriver(onFrame, pace = 1) {
  const base = motionMilliseconds("--fp-motion-base", 200) / 3;
  const paceFor = (direction) => (typeof pace === "function" ? pace(direction) : pace);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let progress = 0;
  let target = 0;
  let last = 0;
  let frame = 0;
  let direction = 1;

  function emit(previous) {
    if (progress !== previous) direction = progress > previous ? 1 : -1;
    onFrame(progress, direction);
  }

  function tick(now) {
    const elapsed = last ? now - last : 16;
    last = now;
    const previous = progress;
    const tau = base * paceFor(target < progress ? -1 : 1);
    progress += (target - progress) * (1 - Math.exp(-elapsed / tau));
    if (Math.abs(target - progress) < 0.002) progress = target;
    emit(previous);
    if (progress !== target) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
      last = 0;
    }
  }

  return {
    set(next) {
      target = next;
      if (reduced.matches) {
        const previous = progress;
        progress = next;
        emit(previous);
      } else if (!frame) {
        frame = requestAnimationFrame(tick);
      }
    },
    scrub(value) {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      const previous = progress;
      progress = value;
      target = value;
      emit(previous);
    },
    redraw() {
      onFrame(progress, direction);
    },
    dispose() {
      cancelAnimationFrame(frame);
    },
  };
}

function boxOf(element, origin) {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    width: rect.width,
    height: rect.height,
  };
}

function applyLayout(motion, wrapper, input, button, progress) {
  const gap = Number.parseFloat(getComputedStyle(wrapper).columnGap) || 12;
  if (motion === "morph-out") {
    const buttonWidth = button.offsetWidth;
    input.style.marginInlineEnd = `${progress * (buttonWidth + gap)}px`;
    button.style.opacity = String(Math.max(0, (progress - 0.45) / 0.55) ** 2);
    button.style.visibility = progress > 0.01 ? "visible" : "hidden";
    button.style.pointerEvents = progress > 0.9 ? "auto" : "none";
    const origin = wrapper.getBoundingClientRect();
    const field = boxOf(input, origin);
    const slot = boxOf(button, origin);
    const width = slot.width * progress;
    return {
      width: origin.width,
      height: origin.height,
      input: field,
      button: { x: slot.x + slot.width - width, y: slot.y, width, height: slot.height },
    };
  }
  const pull = button.offsetLeft - input.offsetLeft - input.offsetWidth + 2;
  button.style.translate = `${-pull * progress}px 0`;
  const origin = wrapper.getBoundingClientRect();
  return {
    width: origin.width,
    height: origin.height,
    input: boxOf(input, origin),
    button: boxOf(button, origin),
  };
}

function resetLayout(input, button) {
  input.style.removeProperty("margin-inline-end");
  button.style.removeProperty("translate");
  button.style.removeProperty("opacity");
  button.style.removeProperty("visibility");
  button.style.removeProperty("pointer-events");
  button.style.removeProperty("color");
}

function bindTriggers(wrapper, input, button, driver, setRing, onResize) {
  let pendingTimer = 0;
  const sync = () => {
    const fused = wrapper.matches(":focus-within") || input.value.length > 0;
    driver.set(fused ? 1 : 0);
    setRing({
      input: input.matches(":focus-visible"),
      button: button.matches(":focus-visible"),
    });
  };
  const deferred = () => {
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(sync, 0);
  };
  wrapper.addEventListener("focusin", sync);
  wrapper.addEventListener("focusout", deferred);
  input.addEventListener("input", sync);
  wrapper.addEventListener("reset", deferred);
  const observer = new ResizeObserver(() => {
    onResize?.();
    driver.redraw();
  });
  observer.observe(wrapper);
  sync();
  return () => {
    clearTimeout(pendingTimer);
    wrapper.removeEventListener("focusin", sync);
    wrapper.removeEventListener("focusout", deferred);
    input.removeEventListener("input", sync);
    wrapper.removeEventListener("reset", deferred);
    observer.disconnect();
  };
}

function createLayer(wrapper) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.style.position = "absolute";
  svg.style.inset = "0";
  svg.style.overflow = "visible";
  svg.style.pointerEvents = "none";
  svg.style.filter = "drop-shadow(0 0.25rem 0.5rem color-mix(in oklab, black 22%, transparent))";
  wrapper.prepend(svg);
  return svg;
}

function size(svg, layout) {
  svg.setAttribute("width", String(layout.width));
  svg.setAttribute("height", String(layout.height));
  svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
}

function roundBoxDistance(x, y, box, corner = Infinity, exponent = 2) {
  const halfWidth = box.width * 0.5;
  const halfHeight = box.height * 0.5;
  const radius = Math.min(corner, halfWidth, halfHeight);
  const qx = Math.abs(x - box.x - halfWidth) - halfWidth + radius;
  const qy = Math.abs(y - box.y - halfHeight) - halfHeight + radius;
  const ax = qx > 0 ? qx : 0;
  const ay = qy > 0 ? qy : 0;
  let outside = 0;
  if (ax > 0 || ay > 0) {
    outside =
      exponent === 2
        ? Math.sqrt(ax * ax + ay * ay)
        : (ax ** exponent + ay ** exponent) ** (1 / exponent);
  }
  const inside = qx > qy ? qx : qy;
  return outside + (inside < 0 ? inside : 0) - radius;
}

function capsuleDistance(x, y, ax, ay, bx, by, radius) {
  const pax = x - ax;
  const pay = y - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const along = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay || 1e-6)));
  return Math.hypot(pax - bax * along, pay - bay * along) - radius;
}

function smoothMin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k));
  return b * (1 - h) + a * h - k * h * (1 - h);
}

const EDGE_PAIRS = [
  null,
  [3, 0],
  [0, 1],
  [3, 1],
  [1, 2],
  null,
  [0, 2],
  [2, 3],
  [2, 3],
  [0, 2],
  null,
  [1, 2],
  [3, 1],
  [0, 1],
  [3, 0],
  null,
];

let gridValues = new Float32Array(0);
let edgeX = new Float32Array(0);
let edgeY = new Float32Array(0);
let adj0 = new Int32Array(0);
let adj1 = new Int32Array(0);
let visited = new Uint8Array(0);
let activeEdges = new Int32Array(0);

function contourPath(field, minX, minY, width, height) {
  const columns = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(height / CELL) + 1;
  const totalGrid = columns * rows;
  if (gridValues.length < totalGrid) gridValues = new Float32Array(totalGrid);
  for (let row = 0; row < rows; row++) {
    const y = minY + row * CELL;
    const rowOffset = row * columns;
    for (let column = 0; column < columns; column++) {
      gridValues[rowOffset + column] = field(minX + column * CELL, y);
    }
  }

  const hCount = rows * columns;
  const totalEdges = hCount * 2;
  if (adj0.length < totalEdges) {
    edgeX = new Float32Array(totalEdges);
    edgeY = new Float32Array(totalEdges);
    adj0 = new Int32Array(totalEdges);
    adj1 = new Int32Array(totalEdges);
    visited = new Uint8Array(totalEdges);
    activeEdges = new Int32Array(totalEdges);
  }

  let activeCount = 0;
  const touchEdge = (id, isVert, column, row) => {
    if (adj0[id] === 0 && adj1[id] === 0) {
      const idx = row * columns + column;
      const first = gridValues[idx];
      const second = isVert ? gridValues[idx + columns] : gridValues[idx + 1];
      const t = first / (first - second);
      edgeX[id] = minX + column * CELL + (isVert ? 0 : t * CELL);
      edgeY[id] = minY + row * CELL + (isVert ? t * CELL : 0);
      adj0[id] = -1;
      adj1[id] = -1;
      activeEdges[activeCount++] = id;
    }
    return id;
  };

  const edgeFor = (side, column, row) => {
    if (side === 0) return touchEdge(row * columns + column, false, column, row);
    if (side === 2) return touchEdge((row + 1) * columns + column, false, column, row + 1);
    if (side === 3) return touchEdge(hCount + row * columns + column, true, column, row);
    return touchEdge(hCount + row * columns + column + 1, true, column + 1, row);
  };

  const link = (from, to) => {
    if (adj0[from] === -1) adj0[from] = to;
    else adj1[from] = to;
    if (adj0[to] === -1) adj0[to] = from;
    else adj1[to] = from;
  };

  for (let row = 0; row < rows - 1; row++) {
    const rowOffset = row * columns;
    const nextRowOffset = rowOffset + columns;
    for (let column = 0; column < columns - 1; column++) {
      const a = gridValues[rowOffset + column];
      const b = gridValues[rowOffset + column + 1];
      const c = gridValues[nextRowOffset + column + 1];
      const d = gridValues[nextRowOffset + column];
      const index = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (index === 0 || index === 15) continue;
      if (index === 5 || index === 10) {
        const centerInside = (a + b + c + d) * 0.25 < 0;
        if ((index === 5) === centerInside) {
          link(edgeFor(0, column, row), edgeFor(1, column, row));
          link(edgeFor(2, column, row), edgeFor(3, column, row));
        } else {
          link(edgeFor(3, column, row), edgeFor(0, column, row));
          link(edgeFor(1, column, row), edgeFor(2, column, row));
        }
      } else {
        const pair = EDGE_PAIRS[index];
        link(edgeFor(pair[0], column, row), edgeFor(pair[1], column, row));
      }
    }
  }

  const parts = [];
  for (let i = 0; i < activeCount; i++) {
    const start = activeEdges[i];
    if (visited[start]) continue;
    const coords = [];
    let previous = -1;
    let current = start;
    while (current !== -1 && !visited[current]) {
      visited[current] = 1;
      coords.push(`${edgeX[current].toFixed(2)} ${edgeY[current].toFixed(2)}`);
      const first = adj0[current];
      const second = adj1[current];
      const next =
        first !== previous && first !== -1 && !visited[first]
          ? first
          : second !== previous && second !== -1 && !visited[second]
            ? second
            : -1;
      previous = current;
      current = next;
    }
    if (coords.length >= 3) parts.push(`M${coords.join("L")}Z`);
  }

  for (let i = 0; i < activeCount; i++) {
    const id = activeEdges[i];
    adj0[id] = 0;
    adj1[id] = 0;
    visited[id] = 0;
  }

  return parts.join("");
}

function gradient(defs, id, from, to) {
  const element = document.createElementNS(SVG_NS, "linearGradient");
  element.setAttribute("id", id);
  element.setAttribute("gradientUnits", "userSpaceOnUse");
  element.setAttribute("y1", "0");
  element.setAttribute("y2", "0");
  const start = document.createElementNS(SVG_NS, "stop");
  start.setAttribute("offset", "0");
  start.style.stopColor = from;
  const end = document.createElementNS(SVG_NS, "stop");
  end.setAttribute("offset", "1");
  end.style.stopColor = to;
  element.append(start, end);
  defs.append(element);
  return element;
}

export function mountSdfForm(wrapper, input, button, options = {}) {
  const { motion = "pull-in", colors = "accent" } = options;
  const palette = COLORS[colors];
  const id = ++uid;
  const svg = createLayer(wrapper);
  const defs = document.createElementNS(SVG_NS, "defs");
  const fillGradient = gradient(defs, `fluid-fill-${id}`, palette.input, palette.button);
  const strokeGradient = gradient(
    defs,
    `fluid-stroke-${id}`,
    palette.strokeInput,
    palette.strokeButton,
  );
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", `url(#fluid-fill-${id})`);
  svg.append(defs, path);
  button.style.color = palette.text;
  let ring = false;

  const driver = createDriver((progress) => {
    const layout = applyLayout(motion, wrapper, input, button, progress);
    size(svg, layout);
    const { input: left, button: right } = layout;
    const present = right.width > 2;
    const center = (left.x + left.width + right.x) / 2;
    const half = Math.max(palette.seam, 0.5);
    for (const element of [fillGradient, strokeGradient]) {
      element.setAttribute("x1", String(center - half));
      element.setAttribute("x2", String(center + half));
    }
    path.setAttribute("stroke", ring ? "var(--fp-focus-ring)" : `url(#fluid-stroke-${id})`);
    path.setAttribute("stroke-width", ring ? String(RING) : "1");
    const morphOut = motion === "morph-out";
    const blend = morphOut ? NECK * (1 - 0.85 * progress) : progress * NECK;
    const cy = layout.height / 2;
    const bulge = morphOut ? Math.sin(Math.PI * progress) : progress;
    const neck = bulge * layout.height * 0.16;
    const ax = left.x + left.width - left.height / 2;
    const bx = right.x + Math.min(right.width, right.height) / 2;
    const field = (x, y) => {
      let distance = roundBoxDistance(x, y, left);
      if (present) {
        distance = smoothMin(distance, roundBoxDistance(x, y, right), blend);
        if (neck > 0.5) {
          distance = smoothMin(distance, capsuleDistance(x, y, ax, cy, bx, cy, neck), blend * 0.5);
        }
      }
      return distance;
    };
    const pad = 6 + blend;
    path.setAttribute(
      "d",
      contourPath(field, -pad, -pad, layout.width + pad * 2, layout.height + pad * 2),
    );
  });
  const unbind = bindTriggers(wrapper, input, button, driver, (next) => {
    ring = next.input || next.button;
    driver.redraw();
  });
  return {
    scrub: driver.scrub,
    dispose() {
      unbind();
      driver.dispose();
      resetLayout(input, button);
      svg.remove();
    },
  };
}

export function mountFilterForm(wrapper, input, button, options = {}) {
  const { motion = "pull-in", colors = "accent", blur = 8, contrast = 18 } = options;
  const palette = COLORS[colors];
  const id = ++uid;
  const svg = createLayer(wrapper);
  const defs = document.createElementNS(SVG_NS, "defs");
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", `fluid-filter-${id}`);
  filter.setAttribute("filterUnits", "userSpaceOnUse");
  filter.setAttribute("color-interpolation-filters", "sRGB");
  const blurNode = document.createElementNS(SVG_NS, "feGaussianBlur");
  blurNode.setAttribute("in", "SourceGraphic");
  blurNode.setAttribute("result", "blur");
  const matrix = document.createElementNS(SVG_NS, "feColorMatrix");
  matrix.setAttribute("in", "blur");
  matrix.setAttribute("type", "matrix");
  const intercept = Math.round((0.5 - contrast * (5 / 12)) * 100) / 100;
  matrix.setAttribute("values", `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${contrast} ${intercept}`);
  matrix.setAttribute("result", "goo");
  const composite = document.createElementNS(SVG_NS, "feComposite");
  composite.setAttribute("in", "SourceGraphic");
  composite.setAttribute("in2", "goo");
  composite.setAttribute("operator", "atop");
  filter.append(blurNode, matrix, composite);
  defs.append(filter);
  const group = document.createElementNS(SVG_NS, "g");
  const shape = (fill) => {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.style.fill = fill;
    return rect;
  };
  const inputRing = shape("var(--fp-focus-ring)");
  const buttonRing = shape("var(--fp-focus-ring)");
  const inputShape = shape(palette.input);
  const buttonShape = shape(palette.button);
  group.append(inputRing, buttonRing, inputShape, buttonShape);
  svg.append(defs, group);
  button.style.color = palette.text;
  let ring = false;

  const place = (rect, box, grow) => {
    rect.setAttribute("x", String(box.x - grow));
    rect.setAttribute("y", String(box.y - grow));
    rect.setAttribute("width", String(Math.max(0, box.width + grow * 2)));
    rect.setAttribute("height", String(box.height + grow * 2));
    rect.setAttribute("rx", String(Math.max(0, Math.min(box.width, box.height) / 2 + grow)));
  };

  const driver = createDriver((progress) => {
    const layout = applyLayout(motion, wrapper, input, button, progress);
    size(svg, layout);
    filter.setAttribute("x", "-24");
    filter.setAttribute("y", "-24");
    filter.setAttribute("width", String(layout.width + 48));
    filter.setAttribute("height", String(layout.height + 48));
    const present = layout.button.width > 2;
    place(inputShape, layout.input, 0);
    place(buttonShape, layout.button, 0);
    place(inputRing, layout.input, RING);
    place(buttonRing, layout.button, RING);
    buttonShape.style.display = present ? "" : "none";
    buttonRing.style.display = present && ring ? "" : "none";
    inputRing.style.display = ring ? "" : "none";
    const morphOut = motion === "morph-out";
    const apart = morphOut ? progress === 0 || progress === 1 : progress === 0;
    if (apart) {
      group.removeAttribute("filter");
    } else {
      blurNode.setAttribute("stdDeviation", String(morphOut ? blur : progress * blur));
      group.setAttribute("filter", `url(#fluid-filter-${id})`);
    }
  });
  const unbind = bindTriggers(wrapper, input, button, driver, (next) => {
    ring = next.input || next.button;
    driver.redraw();
  });
  return {
    scrub: driver.scrub,
    dispose() {
      unbind();
      driver.dispose();
      resetLayout(input, button);
      svg.remove();
    },
  };
}

const SETTLE = 0.002;

export const FLUID_PARAMS = [
  { key: "timeScale", label: "Time scale", group: "Time", min: 0.2, max: 6, step: 0.1, value: 1 },
  { key: "birthPace", label: "Birth pace", group: "Time", min: 0.5, max: 6, step: 0.1, value: 2.2 },
  {
    key: "retractPace",
    label: "Retract pace",
    group: "Time",
    min: 0.5,
    max: 6,
    step: 0.1,
    value: 2.2,
  },
  {
    key: "textFrom",
    label: "Label appears at",
    group: "Time",
    min: 0.3,
    max: 0.95,
    step: 0.01,
    value: 0.6,
  },
  {
    key: "seed",
    label: "Bud seed size",
    group: "Birth",
    min: 0.1,
    max: 1.2,
    step: 0.01,
    value: 0.8,
  },
  {
    key: "growth",
    label: "Bud growth curve",
    group: "Birth",
    min: 0.5,
    max: 4,
    step: 0.05,
    value: 2,
  },
  {
    key: "overshoot",
    label: "Overshoot",
    group: "Birth",
    min: 0,
    max: 0.4,
    step: 0.01,
    value: 0.12,
  },
  { key: "blend", label: "Neck stretch", group: "Birth", min: 4, max: 140, step: 1, value: 70 },
  {
    key: "blendFall",
    label: "Neck release curve",
    group: "Birth",
    min: 0.4,
    max: 4,
    step: 0.05,
    value: 0.95,
  },
  {
    key: "swallowAt",
    label: "Swallow starts at",
    group: "Swallow",
    min: 0.1,
    max: 0.8,
    step: 0.01,
    value: 0.5,
  },
  {
    key: "swallowEase",
    label: "Swallow ease-in",
    group: "Swallow",
    min: 0.5,
    max: 5,
    step: 0.1,
    value: 1.3,
  },
  {
    key: "throat",
    label: "Throat depth",
    group: "Swallow",
    min: 0,
    max: 0.95,
    step: 0.01,
    value: 0.1,
  },
  {
    key: "lump",
    label: "Lump height",
    group: "Swallow",
    min: 0.7,
    max: 1.4,
    step: 0.01,
    value: 1,
  },
  {
    key: "lumpWidth",
    label: "Lump width",
    group: "Swallow",
    min: 0.6,
    max: 2.4,
    step: 0.05,
    value: 1,
  },
  {
    key: "lumpShrink",
    label: "Lump shrink curve",
    group: "Swallow",
    min: 0.2,
    max: 4,
    step: 0.05,
    value: 2.15,
  },
  {
    key: "swallowFade",
    label: "Edge swell fade",
    group: "Swallow",
    min: 0.2,
    max: 4,
    step: 0.05,
    value: 1.5,
  },
  {
    key: "squircle",
    label: "Corner exponent",
    group: "Shape",
    min: 2,
    max: 8,
    step: 0.1,
    value: 2.5,
  },
  {
    key: "haloOpacity",
    label: "Halo opacity",
    group: "Shape",
    min: 0,
    max: 0.6,
    step: 0.01,
    value: 0.3,
  },
  {
    key: "haloWidth",
    label: "Halo width",
    group: "Shape",
    min: 0.5,
    max: 6,
    step: 0.5,
    value: 2.5,
  },
];

export function fluidDefaults() {
  return Object.fromEntries(FLUID_PARAMS.map((entry) => [entry.key, entry.value]));
}

export function mountFluidForm(wrapper, input, button, params = fluidDefaults()) {
  const svg = createLayer(wrapper);
  const halo = document.createElementNS(SVG_NS, "path");
  halo.style.fill = "var(--fp-focus-ring)";
  const body = document.createElementNS(SVG_NS, "path");
  body.style.fill = "var(--fp-orbit-2)";
  body.style.stroke = "var(--fp-border-default)";
  body.setAttribute("stroke-width", "1");
  svg.append(halo, body);
  button.style.color = "var(--fp-accent)";
  const state = { input: false, button: false };

  let swallowing = false;
  let metrics = null;
  let sizedWidth = -1;
  let sizedHeight = -1;

  const measure = () => {
    const origin = wrapper.getBoundingClientRect();
    metrics = {
      width: origin.width,
      height: origin.height,
      field: boxOf(input, origin),
      slot: boxOf(button, origin),
      corner: Number.parseFloat(getComputedStyle(input).borderTopLeftRadius) || 20,
    };
  };

  const driver = createDriver(
    (progress, direction) => {
      if (!metrics) measure();
      const { width: layoutWidth, height: layoutHeight, field, slot, corner } = metrics;
      if (sizedWidth !== layoutWidth || sizedHeight !== layoutHeight) {
        sizedWidth = layoutWidth;
        sizedHeight = layoutHeight;
        size(svg, metrics);
      }
      if (progress === 0 || progress >= params.swallowAt) swallowing = false;
      else if (direction < 0) swallowing = true;
      const shaped = swallowing ? params.swallowAt : progress;
      const travel =
        shaped * shaped * (3 - 2 * shaped) * (1 + params.overshoot * Math.sin(Math.PI * shaped));
      const grow = Math.min(1, Math.max(0, travel)) ** params.growth;
      const startX = field.x + field.width - corner * 0.7;
      let centerX = startX + (slot.x + slot.width / 2 - startX) * travel;
      const centerY = slot.y + slot.height / 2;
      const seed = slot.height * params.seed;
      let width = seed + (slot.width - seed) * grow;
      let height = seed + (slot.height - seed) * grow;
      let fade = 1;
      if (swallowing) {
        const span = Math.log(params.swallowAt / SETTLE);
        const time =
          progress > 0 ? Math.min(1, Math.max(0, Math.log(params.swallowAt / progress) / span)) : 1;
        const depth = time ** params.swallowEase;
        const throat = field.x + field.width * params.throat;
        const entry = Math.min(1, depth / 0.12);
        const rise = entry * entry * (3 - 2 * entry);
        const shrinking = field.height * params.lump * (1 - depth) ** params.lumpShrink;
        centerX += (throat - centerX) * depth;
        height = seed * (1 - rise) + shrinking * rise;
        width = height * params.lumpWidth;
        fade = (1 - depth) ** params.swallowFade;
      }
      const bud = { x: centerX - width / 2, y: centerY - height / 2, width, height };
      const present = progress > 0.01;
      const from = params.textFrom;
      button.style.opacity = String(Math.max(0, (progress - from) / (1 - from)) ** 2);
      button.style.visibility = present ? "visible" : "hidden";
      button.style.pointerEvents = progress > 0.9 ? "auto" : "none";
      const blend = params.blend * (1 - progress) ** params.blendFall * fade;
      const inputDistance = (x, y) => roundBoxDistance(x, y, field, corner, params.squircle);
      const budDistance = (x, y) => roundBoxDistance(x, y, bud, corner, params.squircle);
      const merged = (x, y) => {
        let distance = inputDistance(x, y);
        if (present) {
          distance = smoothMin(distance, budDistance(x, y), blend);
        }
        return distance;
      };
      const pad = 8 + blend;
      body.setAttribute(
        "d",
        contourPath(merged, -pad, -pad, layoutWidth + pad * 2, layoutHeight + pad * 2),
      );
      halo.style.opacity = String(params.haloOpacity);
      const ringed = state.input || (state.button && present);
      if (ringed) {
        const around = (x, y) =>
          Math.min(
            state.input ? inputDistance(x, y) : Infinity,
            state.button && present ? budDistance(x, y) : Infinity,
          ) - params.haloWidth;
        halo.setAttribute(
          "d",
          contourPath(around, -pad, -pad, layoutWidth + pad * 2, layoutHeight + pad * 2),
        );
      } else {
        halo.setAttribute("d", "");
      }
    },
    (direction) => (direction < 0 ? params.retractPace : params.birthPace) * params.timeScale,
  );
  const unbind = bindTriggers(
    wrapper,
    input,
    button,
    driver,
    (next) => {
      state.input = next.input;
      state.button = next.button;
      driver.redraw();
    },
    () => {
      metrics = null;
    },
  );
  return {
    scrub: driver.scrub,
    redraw: driver.redraw,
    dispose() {
      unbind();
      driver.dispose();
      resetLayout(input, button);
      svg.remove();
    },
  };
}
