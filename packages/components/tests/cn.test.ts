import { describe, expect, test } from "vitest";
import { cn } from "../src/runtime/cn.ts";

describe("cn", () => {
  test("joins truthy values with single spaces", () => {
    expect(cn("a", "b")).toBe("a b");
  });

  test("drops false, null, undefined, and empty strings", () => {
    expect(cn("a", false, null, undefined, "", "b")).toBe("a b");
  });

  test("stringifies numbers (including zero)", () => {
    expect(cn("cols", 0, 2)).toBe("cols 0 2");
  });

  test("returns an empty string for no usable values", () => {
    expect(cn(false, null, undefined, "")).toBe("");
  });
});
