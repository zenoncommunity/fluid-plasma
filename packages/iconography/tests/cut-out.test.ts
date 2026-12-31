import assert from "node:assert/strict";
import test from "node:test";

import { cutOut } from "../../../tooling/art/cut-out.ts";
import { parsePath, serialize } from "../../../tooling/art/svg.ts";

const square = parsePath("M4 4L8 4L8 8L4 8Z", "square");
const cut = (d: string) => serialize(cutOut(parsePath(d, "stroke"), square));

test("a stroke that runs under a dark disc loses only the hidden part", () => {
  assert.equal(cut("M0 6L12 6"), "M0 6L4.02 6M7.98 6L12 6");
});

test("a stroke on the edge or outside is left as it was", () => {
  assert.equal(cut("M0 4L12 4"), "M0 4L12 4");
  assert.equal(cut("M0 1C4 2 8 2 12 1"), "M0 1C4 2 8 2 12 1");
});
