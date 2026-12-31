import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();

await import("../src/all.ts");
const { iconRegistry } = await import("../src/registry.ts");
const { FP_ICON_DEFAULT_WEIGHT, FP_ICON_FALLBACK_ICON } = await import("../src/fp-icon.ts");

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;

function mount(markup: string): Element {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.append(host);
  return host.firstElementChild!;
}

function svgOf(el: Element): SVGSVGElement {
  const svg = el.firstElementChild;
  assert.ok(svg instanceof SVGSVGElement, "fp-icon must render an <svg> as its only child");
  return svg;
}

function captureWarn(fn: () => void): string[] {
  const messages: string[] = [];
  const original = console.warn;
  console.warn = (message: string) => {
    messages.push(message);
  };
  try {
    fn();
  } finally {
    console.warn = original;
  }
  return messages;
}

test("renders an inline svg that inherits currentColor at 256 viewport units", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  const svg = svgOf(el);
  assert.equal(svg.getAttribute("viewBox"), "0 0 256 256");
  assert.equal(svg.getAttribute("fill"), "currentColor");
  assert.equal(svg.getAttribute("aria-hidden"), "true");
  assert.ok(svg.querySelector("path") !== null);
});

test("registry data reaches the DOM: star regular path matches the generated module", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  const expected = iconRegistry.star!.paths.regular![0]!.d;
  assert.equal(svgOf(el).querySelector("path")?.getAttribute("d"), expected);
});

test("size attribute drives width and height; default is 1em", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  assert.equal(svgOf(el).style.width, "1em");
  assert.equal(svgOf(el).style.height, "1em");

  el.setAttribute("size", "2.5rem");
  assert.equal(svgOf(el).style.width, "2.5rem");
  assert.equal(svgOf(el).style.height, "2.5rem");

  el.removeAttribute("size");
  assert.equal(svgOf(el).style.width, "1em");
});

test("invalid size falls back to 1em with a warning", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  const warnings = captureWarn(() => el.setAttribute("size", "1em; } body { display:none"));
  assert.equal(svgOf(el).style.width, "1em");
  assert.equal(warnings.filter((m) => m.includes("invalid size")).length, 1);
});

test("weight attribute selects the path variant", () => {
  const star = iconRegistry.star!;
  const available = (Object.keys(star.paths) as (keyof typeof star.paths)[])[0]!;
  const el = mount(`<fp-icon name="star" weight="${available}"></fp-icon>`);
  const selected = star.paths[available]!;
  assert.equal(svgOf(el).querySelector("path")?.getAttribute("d"), selected[0]!.d);
});

test("duotone weight renders layered paths including the 0.2 opacity substrate", () => {
  const duotone = iconRegistry.star!.paths.duotone;
  if (duotone === undefined) {
    const el = mount('<fp-icon name="star" weight="duotone"></fp-icon>');
    assert.equal(
      svgOf(el).querySelector("path")?.getAttribute("d"),
      iconRegistry.star!.paths.regular![0]!.d,
    );
    return;
  }
  const el = mount('<fp-icon name="star" weight="duotone"></fp-icon>');
  const paths = [...svgOf(el).querySelectorAll("path")];
  assert.equal(paths.length, 2);
  assert.equal(paths[0]!.getAttribute("opacity"), "0.2");
  assert.equal(paths[1]!.getAttribute("opacity"), null);
});

test("unknown weight falls back to regular with a warning", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  const warnings = captureWarn(() => el.setAttribute("weight", "chunky"));
  assert.equal(
    svgOf(el).querySelector("path")?.getAttribute("d"),
    iconRegistry.star!.paths.regular![0]!.d,
  );
  assert.equal(warnings.filter((m) => m.includes('unknown weight "chunky"')).length, 1);
});

test("mirror flips horizontally", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  assert.equal(svgOf(el).style.transform, "");
  el.setAttribute("mirror", "");
  assert.equal(svgOf(el).style.transform, "scaleX(-1)");
  el.removeAttribute("mirror");
  assert.equal(svgOf(el).style.transform, "");
});

test("unknown or missing name renders the fallback icon with a warning", async () => {
  const unknown = mount('<fp-icon name="definitely-not-an-icon"></fp-icon>');
  const fallbackPath = iconRegistry[FP_ICON_FALLBACK_ICON]!.paths.regular![0]!.d;
  assert.equal(svgOf(unknown).querySelector("path")?.getAttribute("d"), fallbackPath);

  const anonymous = mount("<fp-icon></fp-icon>");
  assert.equal(svgOf(anonymous).querySelector("path")?.getAttribute("d"), fallbackPath);

  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message: string) => {
    warnings.push(message);
  };
  unknown.setAttribute("name", "also-not-real");
  await Promise.resolve();
  console.warn = original;
  const unknownWarnings = warnings.filter((m) => m.includes('unknown icon "also-not-real"'));
  assert.equal(unknownWarnings.length, 1);
  assert.match(unknownWarnings[0]!, /FpIcon\.register\(\)/);
  assert.doesNotMatch(unknownWarnings[0]!, /packages\/iconography\/icon-subset\.json/);
});

test("label attribute exposes an accessible name and cleans up after itself", () => {
  const el = mount('<fp-icon name="x" label="Delete"></fp-icon>');
  assert.equal(el.getAttribute("role"), "img");
  assert.equal(el.getAttribute("aria-label"), "Delete");
  assert.equal(svgOf(el).getAttribute("aria-hidden"), "true");

  el.removeAttribute("label");
  assert.equal(el.getAttribute("role"), null);
  assert.equal(el.getAttribute("aria-label"), null);
});

test("a user-provided aria-label is never clobbered", () => {
  const el = mount('<fp-icon name="star" aria-label="Favorited"></fp-icon>');
  assert.equal(el.getAttribute("aria-label"), "Favorited");
  assert.equal(el.getAttribute("role"), null);
});

test("rerender keeps exactly one svg child", () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  el.setAttribute("weight", "bold");
  el.setAttribute("size", "3ch");
  el.setAttribute("name", "x");
  assert.equal(el.children.length, 1);
  assert.equal(el.tagName, "FP-ICON");
});

test("every registry icon renders its default-weight path data", () => {
  for (const [name, icon] of Object.entries(iconRegistry)) {
    const host = mount(`<fp-icon name="${name}"></fp-icon>`);
    const expected = icon.paths[FP_ICON_DEFAULT_WEIGHT];
    assert.ok(expected !== undefined && expected.length > 0, `${name} lacks default-weight paths`);
    const paths = [...svgOf(host).querySelectorAll("path")];
    assert.equal(paths.length, expected.length, `${name} must render every default-weight path`);
    assert.equal(paths[0]?.getAttribute("d"), expected[0]!.d, `${name} first path mismatch`);
    host.parentElement?.remove();
  }
});

test("unknown name forces the fallback icon at the default weight", () => {
  const requested = "bold";
  assert.notEqual(requested, FP_ICON_DEFAULT_WEIGHT);
  const el = mount(`<fp-icon name="definitely-not-an-icon" weight="${requested}"></fp-icon>`);
  const expected = iconRegistry[FP_ICON_FALLBACK_ICON]!.paths[FP_ICON_DEFAULT_WEIGHT]![0]!.d;
  assert.equal(svgOf(el).querySelector("path")?.getAttribute("d"), expected);
});

test("a valid weight the icon does not ship degrades to the default weight with a warning", () => {
  const weightVocabulary = ["thin", "light", "bold", "fill", "duotone"] as const;
  let picked: { name: string; weight: string } | undefined;
  for (const [name, icon] of Object.entries(iconRegistry)) {
    for (const weight of weightVocabulary) {
      if (weight !== FP_ICON_DEFAULT_WEIGHT && icon.paths[weight] === undefined) {
        picked = { name, weight };
        break;
      }
    }
    if (picked) break;
  }
  if (picked === undefined) return;
  const icon = iconRegistry[picked.name]!;
  const warnings = captureWarn(() => {
    const el = mount(`<fp-icon name="${picked.name}" weight="${picked.weight}"></fp-icon>`);
    assert.equal(
      svgOf(el).querySelector("path")?.getAttribute("d"),
      icon.paths[FP_ICON_DEFAULT_WEIGHT]![0]!.d,
    );
  });
  assert.equal(warnings.filter((m) => m.includes(`has no ${picked.weight} weight`)).length, 1);
});

test("an svg removed by a re-rendering parent is drawn again", async () => {
  const el = mount('<fp-icon name="star"></fp-icon>');
  el.replaceChildren();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(svgOf(el).querySelector("path") !== null);
});

test("zenon line icons are one stroke in the text colour on the Phosphor grid", () => {
  const path = svgOf(mount('<fp-icon name="zenon-tokens"></fp-icon>')).querySelector("path")!;
  assert.equal(path.getAttribute("fill"), "none");
  assert.equal(path.getAttribute("stroke"), "currentColor");
  assert.equal(path.getAttribute("stroke-width"), "16");
  assert.equal(path.getAttribute("stroke-linecap"), "round");
});

test("colour art is opt-in: registering it redraws icons already on the page", async () => {
  const messages: string[] = [];
  const original = console.warn;
  console.warn = (message: string) => {
    messages.push(message);
  };
  const el = mount('<fp-icon name="zenon-pillar" weight="color"></fp-icon>');
  await Promise.resolve();
  console.warn = original;
  assert.equal(svgOf(el).querySelectorAll("path").length, 1);
  assert.match(messages.join(), /zenon-pillar" has no color weight/);

  await import("../src/color/index.ts");

  assert.ok(svgOf(el).querySelectorAll("path").length > 1);
  const { FpIcon } = await import("../src/fp-icon.ts");
  FpIcon.register([
    {
      name: "zenon-color-only-test",
      paths: { color: [{ d: "M0 0L10 10Z", fill: "#9AA0A6" }] },
    },
  ]);
  const only = mount('<fp-icon name="zenon-color-only-test"></fp-icon>');
  const fills = [...svgOf(only).querySelectorAll("path")].map((path) => path.getAttribute("fill"));
  assert.ok(fills.includes("#9AA0A6"), "a colour-only name draws its art at any weight");
});

test("colour art paints brand hues from tokens and leaves no stroke attributes behind", async () => {
  await import("../src/color/index.ts");
  const el = mount('<fp-icon name="zenon-overview" weight="color"></fp-icon>');
  assert.match(svgOf(el).innerHTML, /var\(--fp-accent-brand, ?#73EB48\)/);
  assert.equal(svgOf(el).querySelector("[id], [clip-path], [mask]"), null);
  el.setAttribute("name", "star");
  el.removeAttribute("weight");
  const path = svgOf(el).querySelector("path")!;
  assert.deepEqual(
    [...path.attributes].map((a) => a.name),
    ["d"],
  );
});
