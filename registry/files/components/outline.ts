/**
 * Registers `<fp-outline>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { mountLiquidOutline, type LiquidOutlineHandle } from "../runtime/motion/liquid-drops.ts";

const RAIL_X = 6;
const SPY_SLACK = 24;
const HEADINGS = "h2, h3";
const SKIP = "[data-outline-skip]";

let outlineIds = 0;

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "section";

/**
 * A table of contents for one page. The bead on its rail follows the section
 * you are reading.
 *
 * Give it links to anchors on the page, with `data-level="3"` on nested ones,
 * or point `for` at a container and it lists that container's `h2` and `h3`
 * headings. Headings inside `[data-outline-skip]` are left out.
 *
 * Anatomy from `06.17 Outline` in `design/fluid-plasma.figcraft`.
 *
 * @slot - Anchor links, when `for` is not set.
 */
export class FpOutline extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-outline";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["for", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** CSS selector of the container whose headings are listed. @property */
  for: string = "";
  /** Title of the list and name of the navigation landmark. @property */
  label: string = "On this page";

  #teardown: (() => void)[] = [];
  #links: HTMLAnchorElement[] = [];
  #targets: (HTMLElement | null)[] = [];
  #margins: number[] = [];
  #scrollerEl: Element | null = null;
  #signature = "";
  #current: HTMLAnchorElement | null = null;
  #locked: { settled: boolean } | null = null;
  #lockListening = false;
  #frame = 0;
  #rebuild = 0;
  #canvas: HTMLCanvasElement | null = null;
  #bead: LiquidOutlineHandle | null = null;
  #observer: IntersectionObserver | null = null;
  #contentObserver: MutationObserver | null = null;
  #observedRoot: Node | null = null;
  #ownsName = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#stop();
    if (this.isConnected) this.#start();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stop();
  }

  #listen(
    target: EventTarget,
    type: string,
    listener: (event: Event) => void,
    options: AddEventListenerOptions = {},
  ): void {
    target.addEventListener(type, listener, options);
    this.#teardown.push(() => target.removeEventListener(type, listener, options));
  }

  #start(): void {
    this.#name();
    this.#listen(document, "scroll", this.#onScroll, { capture: true, passive: true });
    this.#listen(this, "click", this.#onClick);
    this.#listen(window, "resize", this.#onScroll, { passive: true });

    this.#contentObserver = new MutationObserver((records) => {
      if (this.#isSelfMutation(records)) return;
      this.#queueBuild();
    });
    this.#syncContentObserver();

    const size = new ResizeObserver(() => {
      this.#refreshTargets();
      this.#layout();
    });
    size.observe(this);
    this.#teardown.push(() => size.disconnect());

    this.#build();
  }

  #stop(): void {
    this.#setLockListeners(false);
    for (const cleanup of this.#teardown.splice(0)) cleanup();
    this.#contentObserver?.disconnect();
    this.#contentObserver = null;
    this.#observedRoot = null;
    cancelAnimationFrame(this.#frame);
    cancelAnimationFrame(this.#rebuild);
    this.#frame = 0;
    this.#rebuild = 0;
    this.#observer?.disconnect();
    this.#observer = null;
    this.#dropBead();
    this.#signature = "";
    this.#links = [];
    this.#targets = [];
    this.#margins = [];
    this.#scrollerEl = null;
    this.#current = null;
    this.#locked = null;
  }

  #setLockListeners(on: boolean): void {
    if (on === this.#lockListening) return;
    this.#lockListening = on;
    if (on) {
      document.addEventListener("scrollend", this.#onScrollEnd, { capture: true, passive: true });
      document.addEventListener("wheel", this.#unlock, { capture: true, passive: true });
      document.addEventListener("touchstart", this.#unlock, { capture: true, passive: true });
      document.addEventListener("keydown", this.#unlock, { capture: true, passive: true });
      document.addEventListener("pointerdown", this.#unlock, { capture: true, passive: true });
    } else {
      document.removeEventListener("scrollend", this.#onScrollEnd, { capture: true });
      document.removeEventListener("wheel", this.#unlock, { capture: true });
      document.removeEventListener("touchstart", this.#unlock, { capture: true });
      document.removeEventListener("keydown", this.#unlock, { capture: true });
      document.removeEventListener("pointerdown", this.#unlock, { capture: true });
    }
  }

  #container(): Element | null {
    if (!this.for) return null;
    try {
      return document.querySelector(this.for);
    } catch {
      return null;
    }
  }

  #syncContentObserver(): void {
    if (!this.#contentObserver) return;
    const root = this.for ? (this.#container() ?? document.body) : this;
    if (root === this.#observedRoot && root.isConnected) return;
    this.#contentObserver.disconnect();
    this.#observedRoot = root;
    this.#contentObserver.observe(root, { childList: true, subtree: true });
  }

  #isSelfMutation(records: MutationRecord[]): boolean {
    if (this.for) {
      return records.every((record) => this.contains(record.target));
    }
    return records.every((record) => {
      if (record.target !== this) return false;
      const nodes = [...record.addedNodes, ...record.removedNodes];
      return (
        nodes.length > 0 &&
        nodes.every(
          (node) =>
            node instanceof Element &&
            (node.getAttribute("data-fp-part") === "rail" ||
              node.getAttribute("data-fp-part") === "title"),
        )
      );
    });
  }

  #name(): void {
    if (!this.hasAttribute("role")) this.setAttribute("role", "navigation");
    let title = this.querySelector<HTMLElement>(':scope > [data-fp-part="title"]');
    if (!title) {
      title = document.createElement("span");
      title.setAttribute("data-fp-part", "title");
      title.id = `fp-outline-${++outlineIds}`;
      this.prepend(title);
    }
    title.textContent = this.label;
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) this.setAttribute("aria-labelledby", title.id);
  }

  #queueBuild(): void {
    cancelAnimationFrame(this.#rebuild);
    this.#rebuild = requestAnimationFrame(() => this.#build());
  }

  #headings(): HTMLElement[] {
    const container = this.#container();
    if (!container) return [];
    return [...container.querySelectorAll<HTMLElement>(HEADINGS)].filter(
      (heading) => !heading.closest(SKIP) && heading.textContent.trim(),
    );
  }

  #generate(): void {
    const headings = this.#headings();
    for (const heading of headings) {
      if (heading.id) continue;
      const base = slug(heading.textContent);
      let id = base;
      for (let n = 2; document.getElementById(id); n++) id = `${base}-${n}`;
      heading.id = id;
    }
    const wanted = headings.map((heading) => ({
      id: heading.id,
      level: heading.tagName.slice(1),
      text: heading.textContent.trim(),
    }));
    const signature = JSON.stringify(wanted);
    if (signature === this.#signature) return;
    this.#signature = signature;
    for (const link of this.querySelectorAll(":scope > a[data-fp-generated]")) link.remove();
    for (const { id, level, text } of wanted) {
      const link = document.createElement("a");
      link.href = `#${id}`;
      link.textContent = text;
      link.dataset.level = level;
      link.toggleAttribute("data-fp-generated", true);
      this.append(link);
    }
  }

  #build(): void {
    this.#syncContentObserver();
    if (this.for) this.#generate();
    else {
      this.#signature = "";
      for (const link of this.querySelectorAll(":scope > a[data-fp-generated]")) link.remove();
    }
    const links = [...this.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
    if (links.length === this.#links.length && links.every((link, i) => link === this.#links[i])) {
      return;
    }
    this.#links = links;
    this.#current = null;
    this.toggleAttribute("data-empty", links.length === 0);
    this.#observer?.disconnect();
    this.#observer = new IntersectionObserver(() => this.#onScroll(), {
      threshold: [0, 1],
    });
    this.#refreshTargets();
    for (const target of this.#targets) {
      if (target) this.#observer.observe(target);
    }
    this.#dropBead();
    this.#spy();
    this.#layout();
  }

  #refreshTargets(): void {
    this.#targets = this.#links.map((link) => this.#target(link));
    this.#margins = this.#targets.map((target) =>
      target ? Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0 : 0,
    );
    const firstConnected = this.#targets.find((target) => target?.isConnected) ?? null;
    this.#scrollerEl = firstConnected ? scrollParent(firstConnected) : null;
  }

  #target(link: HTMLAnchorElement): HTMLElement | null {
    const id = link.getAttribute("href")?.slice(1) ?? "";
    return id ? document.getElementById(decodeURIComponent(id)) : null;
  }

  #layout(): void {
    const first = this.#links[0];
    const last = this.#links.at(-1);
    if (!first || !last || !this.#current || !first.offsetHeight) return;
    const top = first.offsetTop;
    const height = `${last.offsetTop + last.offsetHeight - top}px`;
    if (!this.#canvas) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("data-fp-part", "rail");
      canvas.style.top = `${top}px`;
      canvas.style.width = `${RAIL_X * 2}px`;
      canvas.style.height = height;
      this.append(canvas);
      this.#canvas = canvas;
      this.#bead = mountLiquidOutline(canvas, { railX: RAIL_X, target: this.#current });
      this.toggleAttribute("data-bead", true);
    } else {
      this.#canvas.style.top = `${top}px`;
      this.#canvas.style.height = height;
      this.#bead?.resize();
    }
    this.#bead?.moveTo(this.#current, { immediate: true });
  }

  #dropBead(): void {
    this.#bead?.dispose();
    this.#bead = null;
    this.#canvas?.remove();
    this.#canvas = null;
    this.removeAttribute("data-bead");
  }

  #select(link: HTMLAnchorElement): void {
    if (link === this.#current) return;
    this.#current?.removeAttribute("aria-current");
    link.setAttribute("aria-current", "location");
    this.#current = link;
    if (this.#bead) this.#bead.moveTo(link);
    else this.#layout();
  }

  #spy(): void {
    let current: HTMLAnchorElement | undefined;
    let last: HTMLAnchorElement | undefined;
    let scroller = this.#scrollerEl?.isConnected ? this.#scrollerEl : null;
    let base: number | null = null;
    for (let i = 0; i < this.#links.length; i++) {
      const link = this.#links[i]!;
      let target = this.#targets[i];
      if (!target || !target.isConnected) {
        target = this.#target(link);
        this.#targets[i] = target;
        this.#margins[i] = target
          ? Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
          : 0;
      }
      if (!target) continue;
      const rect = target.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;
      if (!scroller) {
        scroller = scrollParent(target);
        this.#scrollerEl = scroller;
      }
      if (base === null) {
        base = scroller === document.scrollingElement ? 0 : rectTop(scroller);
      }
      last = link;
      const margin = this.#margins[i] ?? 0;
      if (!current || rect.top - base <= margin + SPY_SLACK) {
        current = link;
      }
    }
    if (
      scroller &&
      scroller.scrollHeight > scroller.clientHeight &&
      scroller.scrollTop > 0 &&
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
    ) {
      current = last;
    }
    const chosen = current ?? this.#links[0];
    if (chosen) this.#select(chosen);
  }

  #onScroll = (): void => {
    if (this.#locked?.settled) this.#unlock();
    if (this.#locked || this.#frame) return;
    this.#frame = requestAnimationFrame(() => {
      this.#frame = 0;
      if (!this.#locked) this.#spy();
    });
  };

  #onScrollEnd = (): void => {
    if (this.#locked) this.#locked.settled = true;
  };

  #unlock = (): void => {
    this.#locked = null;
    this.#setLockListeners(false);
  };

  #onClick = (event: Event): void => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link) return;
    this.#locked = { settled: false };
    this.#setLockListeners(true);
    this.#select(link);
  };
}

function scrollParent(element: Element): Element {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node === document.body || node === document.documentElement) break;
    const { overflowY } = getComputedStyle(node);
    if (/auto|scroll/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

function rectTop(element: Element | null): number {
  return element?.getBoundingClientRect().top ?? 0;
}

FpOutline.define();
