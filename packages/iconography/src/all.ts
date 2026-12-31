import { FpIcon } from "./fp-icon.ts";
import { iconRegistry } from "./registry.ts";

export * from "./fp-icon.ts";

FpIcon.provide(Object.values(iconRegistry));
