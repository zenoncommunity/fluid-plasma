import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();

const { FpIcon } = await import("../src/fp-icon.ts");
const { iconRegistry } = await import("../src/registry.ts");
const { iconStar } = await import("../src/icons/star.ts");

const { test } = await import("node:test");
const assert = (await import("node:assert/strict")).default;

function drawn(name: string): string | null | undefined {
  const el = document.createElement("fp-icon");
  el.setAttribute("name", name);
  document.body.append(el);
  return el.querySelector("path")?.getAttribute("d");
}

const pathOf = (name: string): string => iconRegistry[name]!.paths.regular![0]!.d;

test("importing fp-icon alone draws only the fallback and what was registered", () => {
  const warn = console.warn;
  console.warn = () => {};
  assert.equal(drawn("star"), pathOf("question"));
  console.warn = warn;
  FpIcon.provide([iconStar]);
  assert.equal(drawn("star"), pathOf("star"));
});

test("provide keeps what a consumer registered, register replaces it", async () => {
  const own = { name: "star", paths: { regular: [{ d: "M0 0L1 1Z" }] } };
  FpIcon.register([own]);
  FpIcon.provide([iconStar]);
  await import("../src/all.ts");
  assert.equal(drawn("star"), "M0 0L1 1Z");
  assert.equal(drawn("x"), pathOf("x"));
});
