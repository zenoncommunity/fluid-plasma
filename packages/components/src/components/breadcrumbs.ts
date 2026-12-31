/**
 * Registers `<fp-breadcrumbs>` and `<fp-crumb>` and exports the corresponding element classes.
 *
 * @module
 */

import { html, nothing } from "@elenajs/core";
import { FpIcon } from "@znn/fp-icons";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconCaretRight, iconCopy]);

const CRUMB_ATTRIBUTES = ["aria-current"];
const BONE_COUNT = 3;

/**
 * One step of an `fp-breadcrumbs` trail. A link with `href`, plain text without
 * it.
 *
 * Anatomy from `06.05 Crumb` in `design/fluid-plasma.figcraft`.
 *
 * @event click - Fired when the crumb is activated.
 */
export class FpCrumb extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-crumb";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["href", "current", "size", "icon", "label"];
  /** Selector for the inner control managed by Elena. */
  static override element: string = "[data-fp-part='control']";
  /** Events forwarded from the inner control. */
  static override events: string[] = ["focus", "blur"];

  /** Host attributes that trigger attributeChangedCallback. */
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, ...CRUMB_ATTRIBUTES];
  }

  /** URL the crumb links to. @property */
  href: string = "";
  /** Marks the page in front of the reader. @property */
  current: boolean = false;
  /** `s` is the small crumb. Empty follows the trail. @property */
  size: "" | "m" | "s" = "";
  /** Name of an fp-icon shown before the text, or alone without text. @property */
  icon: string = "";
  /** Accessible name for a crumb that shows only an icon. @property */
  label: string = "";

  /** Applies a change to an observed host attribute. */
  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (CRUMB_ATTRIBUTES.includes(name)) {
      if (oldValue !== newValue) this.requestUpdate();
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  /** Builds the Elena template for the current property values. */
  override render(): ReturnType<typeof html> {
    const separator = html`<fp-icon data-fp-part="separator" name="caret-right"></fp-icon>`;
    const icon = this.icon
      ? html`<fp-icon data-fp-part="icon" name="${this.icon}"></fp-icon>`
      : nothing;
    if (!this.href)
      return html`${separator}<span data-fp-part="control">${icon}${this.text}</span>`;
    return html`${separator}<a data-fp-part="control" href="${this.href}">${icon}${this.text}</a>`;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    const control = this.element;
    if (!control) return;
    const current = this.current || this.getAttribute("aria-current") === "page";
    setAttr(control, "aria-current", current ? "page" : null);
    setAttr(control, "aria-label", this.label || null);
    const iconOnly = this.icon !== "" && !this.text.trim();
    if (control.hasAttribute("data-icon-only") !== iconOnly) {
      control.toggleAttribute("data-icon-only", iconOnly);
    }
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.text.trim() && !this.label) this.warnMissingAccessibleName();
  }
}

FpCrumb.define();

/**
 * The path from the start of a product to the page in front of the reader. Fill
 * it with `fp-crumb` elements and mark the last one `current`.
 *
 * `collapsed` folds the middle crumbs behind one button, `copy` adds a copy
 * button after the last crumb and `loading` shows placeholders.
 *
 * Anatomy from `06.06 Breadcrumbs` in `design/fluid-plasma.figcraft`.
 *
 * @event expand - Fired when the folded crumbs are shown.
 * @event crumb-copy - Fired before `copy` is written to the clipboard. `detail.value` holds it. Cancel it to copy yourself.
 * @slot - The `fp-crumb` elements.
 */
export class FpBreadcrumbs extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-breadcrumbs";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["size", "collapsed", "loading", "copy", "label"];

  /** `s` is the small trail. @property */
  size: "m" | "s" = "m";
  /** Folds every crumb between the first and the last. @property */
  collapsed: boolean = false;
  /** Shows placeholders in place of the crumbs. @property */
  loading: boolean = false;
  /** Full text a copy button writes to the clipboard. Empty hides the button. @property */
  copy: string = "";
  /** Accessible name of the navigation landmark. @property */
  label: string = "Breadcrumb";

  #observer: MutationObserver | null = null;
  #ownsName = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observe();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  #observe(): void {
    this.#observer?.observe(this, { childList: true });
    const list = this.querySelector(':scope > [data-fp-part="list"]');
    if (list) this.#observer?.observe(list, { childList: true });
  }

  #list(): HTMLElement {
    let list = this.querySelector<HTMLElement>(':scope > [data-fp-part="list"]');
    if (!list) {
      list = document.createElement("div");
      list.setAttribute("data-fp-part", "list");
      list.setAttribute("role", "list");
      this.prepend(list);
    }
    return list;
  }

  #sync(): void {
    if (!this.isConnected) return;
    if (!this.hasAttribute("role")) setAttr(this, "role", "navigation");
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) setAttr(this, "aria-label", this.label);
    setAttr(this, "aria-busy", this.loading ? "true" : null);

    const list = this.#list();
    for (const crumb of this.querySelectorAll(":scope > fp-crumb")) list.append(crumb);
    this.#observe();

    const crumbs = [...list.querySelectorAll(":scope > fp-crumb")];
    for (const crumb of crumbs) setAttr(crumb, "role", "listitem");
    this.#syncFold(list, crumbs);
    this.#syncCopy();
    this.#syncBones();
    this.#observer?.takeRecords();
  }

  #syncFold(list: HTMLElement, crumbs: Element[]): void {
    const folds = this.collapsed && !this.loading && crumbs.length > 2;
    crumbs.forEach((crumb, index) => {
      crumb.toggleAttribute("data-folded", folds && index > 0 && index < crumbs.length - 1);
    });

    let more = list.querySelector<HTMLElement>(':scope > [data-fp-part="more"]');
    if (!folds) {
      more?.remove();
      return;
    }
    if (!more) {
      more = document.createElement("span");
      more.setAttribute("data-fp-part", "more");
      more.setAttribute("role", "listitem");
      const separator = document.createElement("fp-icon");
      separator.setAttribute("name", "caret-right");
      separator.setAttribute("data-fp-part", "separator");
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", "Show all steps");
      button.textContent = "…";
      more.append(separator, button);
    }
    if (crumbs[0]?.nextElementSibling !== more) crumbs[0]?.after(more);
  }

  #syncCopy(): void {
    let button = this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="copy"]');
    if (!this.copy || this.loading) {
      button?.remove();
      return;
    }
    if (button) return;
    button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-fp-part", "copy");
    button.setAttribute("aria-label", "Copy to clipboard");
    const icon = document.createElement("fp-icon");
    icon.setAttribute("name", "copy");
    button.append(icon);
    this.append(button);
  }

  #syncBones(): void {
    let bones = this.querySelector<HTMLElement>(':scope > [data-fp-part="bones"]');
    if (!this.loading) {
      bones?.remove();
      return;
    }
    if (bones) return;
    bones = document.createElement("span");
    bones.setAttribute("data-fp-part", "bones");
    bones.setAttribute("aria-hidden", "true");
    for (let index = 0; index < BONE_COUNT; index++) {
      if (index > 0) {
        const separator = document.createElement("fp-icon");
        separator.setAttribute("name", "caret-right");
        separator.setAttribute("data-fp-part", "separator");
        bones.append(separator);
      }
      const bone = document.createElement("span");
      bone.setAttribute("data-fp-part", "bone");
      bones.append(bone);
    }
    this.append(bones);
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    if (target.closest('[data-fp-part="more"] button')) {
      this.collapsed = false;
      this.toggleAttribute("data-unfolded", true);
      this.#sync();
      this.querySelector<HTMLElement>(
        ':scope > [data-fp-part="list"] > fp-crumb:nth-of-type(2) a',
      )?.focus();
      emit(this, "expand");
      return;
    }
    if (target.closest('[data-fp-part="copy"]')?.parentElement !== this) return;
    const value = this.copy;
    if (!emit(this, "crumb-copy", { detail: { value }, cancelable: true })) return;
    navigator.clipboard?.writeText(value).catch(() => {});
  };
}

FpBreadcrumbs.define();

/** Supported values of `FpBreadcrumbs.size`. */
export type FpBreadcrumbsSize = FpBreadcrumbs["size"];
