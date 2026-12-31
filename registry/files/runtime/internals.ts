import { devWarn, type ComponentConstructor } from "./fp-base.ts";

const internalsCache = new WeakMap<HTMLElement, ElementInternals>();

/** Returns cached element internals or null if the host cannot attach them. */
export function internals(host: HTMLElement): ElementInternals | null {
  const cached = internalsCache.get(host);
  if (cached) return cached;
  if (typeof host.attachInternals !== "function") {
    devWarn(host.constructor as unknown as ComponentConstructor, "ElementInternals unsupported");
    return null;
  }
  try {
    const attached = host.attachInternals();
    internalsCache.set(host, attached);
    return attached;
  } catch {
    devWarn(
      host.constructor as unknown as ComponentConstructor,
      "attachInternals failed — declare static formAssociated = true",
    );
    return null;
  }
}

/** Sets the submitted form value and optional state for restoration. */
export function setFormValue(
  host: HTMLElement,
  value: string | FormData | null,
  state?: string | FormData | null,
): void {
  internals(host)?.setFormValue(value, state ?? undefined);
}

/** Updates constraint flags, validation message and optional focus anchor. */
export function setValidity(
  host: HTMLElement,
  flags: ValidityStateFlags,
  message?: string,
  anchor?: HTMLElement,
): void {
  internals(host)?.setValidity(flags, message, anchor);
}

/** Adds or removes a named state for CSS :state() selectors. */
export function toggleCustomState(host: HTMLElement, name: string, on: boolean): void {
  const states = internals(host)?.states;
  if (!states || states.has(name) === on) return;
  if (on) states.add(name);
  else states.delete(name);
}

/** Checks form constraints and returns whether the control is valid. */
export function checkValidity(host: HTMLElement): boolean {
  return internals(host)?.checkValidity() ?? true;
}

/** Checks constraints and asks the browser to present any validation error. */
export function reportValidity(host: HTMLElement): boolean {
  return internals(host)?.reportValidity() ?? true;
}
