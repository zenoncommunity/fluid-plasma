import { reducedMotion, tick } from "./styles.ts";

export async function mount<T extends Element>(markup: string): Promise<T> {
  const frame = document.createElement("div");
  frame.style.padding = "8rem";
  frame.innerHTML = markup;
  document.body.replaceChildren(frame);
  await tick();
  return frame.firstElementChild as T;
}

export async function still(): Promise<void> {
  await reducedMotion("reduce");
}

export async function moving(): Promise<void> {
  await reducedMotion("no-preference");
}

export async function until(check: () => boolean, tries = 150): Promise<void> {
  for (let i = 0; i < tries && !check(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  if (!check()) throw new Error("condition never held");
}
