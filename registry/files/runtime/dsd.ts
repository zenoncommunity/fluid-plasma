function warn(scope: string, message: string): void {
  console.warn(`[fp:dsd] ${scope}: ${message}`);
}

/** Returns an open declarative shadow template or an empty string for an inaccessible root. */
export function serializeShadowRoot(host: HTMLElement): string {
  const root = host.shadowRoot;
  if (!root) return "";
  if (root.mode === "closed") {
    warn(host.localName, "closed shadow root — open roots only, serialized as nothing");
    return "";
  }
  return `<template shadowrootmode="open">${root.innerHTML}</template>`;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Serializes the host, attributes, open shadow template and light DOM as HTML. */
export function serializeOpenDsd(host: HTMLElement): string {
  const attrs = Array.from(host.attributes)
    .map((a) => ` ${a.name}="${escapeAttr(a.value)}"`)
    .join("");
  return `<${host.localName}${attrs}>${serializeShadowRoot(
    host,
  )}${host.innerHTML}</${host.localName}>`;
}

/** Upgrades a host and reports whether its open shadow root contains elements. */
export function hydrate(
  host: HTMLElement,
  registry: CustomElementRegistry = customElements,
): boolean {
  const root = host.shadowRoot;
  if (root && root.mode === "closed") {
    warn(host.localName, "closed declarative roots unsupported — hydration refused");
    return false;
  }
  try {
    registry.upgrade(host);
  } catch {}
  const after = host.shadowRoot;
  return after !== null && after.childElementCount > 0;
}
