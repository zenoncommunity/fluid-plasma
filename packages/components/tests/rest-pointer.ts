import { beforeAll } from "vitest";
import { userEvent } from "vitest/browser";

beforeAll(async () => {
  await userEvent.hover(document.body, { position: { x: 1, y: 1 } });
});
