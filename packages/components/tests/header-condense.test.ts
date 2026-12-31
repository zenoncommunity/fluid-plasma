import { expect, test } from "vitest";

import "../src/components/header.ts";
import { tick } from "./styles.ts";

test("a condensing header follows its own scroll box, not the page", async () => {
  document.body.innerHTML = `<div id="box" style="height: 100px; overflow-y: auto">
      <fp-header condense><a slot="brand" href="#a">Zenon</a></fp-header>
      <div style="height: 600px"></div>
    </div><div style="height: 2000px"></div>`;
  await tick();
  const header = document.querySelector("fp-header")!;
  window.scrollTo({ top: 200, behavior: "instant" });
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(header.hasAttribute("data-condensed")).toBe(false);
  const box = document.querySelector("#box")!;
  box.scrollTo({ top: 60, behavior: "instant" });
  await expect.poll(() => header.hasAttribute("data-condensed")).toBe(true);
  box.scrollTo({ top: 0, behavior: "instant" });
  await expect.poll(() => header.hasAttribute("data-condensed")).toBe(false);
  window.scrollTo({ top: 0, behavior: "instant" });
});
