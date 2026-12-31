/**
 * Moves the authored children of `host` to where `route` sends them. Parts the
 * component made, and the canvas that liquid motion draws on, stay put.
 */
export function adoptChildren(
  host: Element,
  route: (node: ChildNode, slot: string | null) => Element | null,
): void {
  for (const node of [...host.childNodes]) {
    if (node instanceof Element) {
      if (node.hasAttribute("data-fp-part") || node.localName === "canvas") continue;
      route(node, node.getAttribute("slot"))?.append(node);
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      route(node, null)?.append(node);
    }
  }
}
