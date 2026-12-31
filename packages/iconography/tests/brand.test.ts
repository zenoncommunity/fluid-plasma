import { Window } from "happy-dom";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as brand from "../src/brand/index.ts";

const { brandMarks, brandSvg } = brand;

const expected: Record<string, string> = {
  "zenon-logomark": "0 0 208.14 320",
  "qsr-logomark": "0 0 237.36 320",
  "zenon-wordmark": "0 0 346.86 74.27",
  "network-of-momentum-wordmark": "0 0 1092.46 74.27",
  "nom-wordmark": "0 0 201.25 73.14",
};

function parse(markup: string) {
  const window = new Window();
  window.document.body.innerHTML = markup;
  return window.document.body.firstElementChild!;
}

test("brand: all five Brand kit marks ship with their exact viewBox", () => {
  assert.deepEqual(
    Object.fromEntries(brandMarks.map((mark) => [mark.name, mark.viewBox])),
    expected,
  );
  for (const mark of brandMarks) {
    assert.equal(mark.viewBox, `0 0 ${mark.width} ${mark.height}`);
  }
});

test("brand: every mark renders one non-empty currentColor path", () => {
  for (const mark of brandMarks) {
    const svg = parse(brandSvg(mark));
    assert.equal(svg.tagName.toLowerCase(), "svg", mark.name);
    assert.equal(svg.getAttribute("viewBox"), expected[mark.name]);
    assert.equal(svg.getAttribute("fill"), "currentColor");
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    assert.equal(svg.children.length, 1);
    const path = svg.children[0]!;
    assert.match(path.getAttribute("d") ?? "", /^M[\d.\sMLCZ-]+Z$/, mark.name);
    assert.equal(path.getAttribute("fill"), null);
    assert.equal(path.getAttribute("fill-rule"), mark.fillRule);
    assert.doesNotMatch(brandSvg(mark), /#[0-9a-f]{6}|clipPath|\bid=/i);
  }
});

test("brand: a label names the image and is escaped", () => {
  const svg = parse(brandSvg(brandMarks[0]!, { label: 'Zenon "Network" <&>' }));
  assert.equal(svg.getAttribute("role"), "img");
  assert.equal(svg.getAttribute("aria-label"), 'Zenon "Network" <&>');
  assert.equal(svg.getAttribute("aria-hidden"), null);
});

test("brand: package.json exposes the brand entry points", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as {
    exports: Record<string, string>;
  };
  assert.equal(pkg.exports["./brand"], "./src/brand/index.ts");
  assert.equal(pkg.exports["./brand/*"], "./src/brand/*.ts");
});
