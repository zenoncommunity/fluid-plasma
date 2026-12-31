import { cdp } from "vitest/browser";

import "../src/styles/plasma.css";

export function resolved(property: string, value: string, parent: Element = document.body): string {
  const probe = document.createElement("div");
  probe.style.setProperty(property, value);
  parent.appendChild(probe);
  const out = getComputedStyle(probe).getPropertyValue(property);
  probe.remove();
  return out;
}

export async function settles(read: () => string, expected: string): Promise<void> {
  for (let i = 0; i < 100 && read() !== expected; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (read() !== expected) {
    throw new Error(`expected computed style ${expected}, got ${read()}`);
  }
}

export function allRules(): CSSRule[] {
  const out: CSSRule[] = [];
  const walk = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      out.push(rule);
      if (rule instanceof CSSImportRule && rule.styleSheet) walk(rule.styleSheet.cssRules);
      const nested = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules;
      if (nested) walk(nested);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules);
  return out;
}

export function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30));
}

export async function reducedMotion(value: "reduce" | "no-preference"): Promise<void> {
  await cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });
}
