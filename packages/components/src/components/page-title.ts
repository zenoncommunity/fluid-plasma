/**
 * Registers `<fp-page-title>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { iconCopy } from "@znn/fp-icons/icons/copy.ts";
import { iconWarning } from "@znn/fp-icons/icons/warning.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconCheck, iconCopy, iconWarning]);

/**
 * The heading block of a page: an eyebrow, the title with badges and actions,
 * a code or hash the reader can copy, and a description.
 *
 * Put children in it with `slot="eyebrow"`, `slot="title"`, `slot="badge"`,
 * `slot="actions"` and `slot="description"`.
 *
 * Anatomy from `07.03 Page title` in `design/fluid-plasma.figcraft`.
 *
 * @event code-copy - Fired after the code was copied.
 * @slot eyebrow - A short category above the title.
 * @slot title - The heading element, usually an `h1`.
 * @slot badge - Badges beside the title.
 * @slot actions - Buttons at the end of the title row.
 * @slot description - A sentence or two about the page.
 */
export class FpPageTitle extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-page-title";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["code"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["eyebrow", "title", "badge", "actions", "description"];

  /** A tag name, address or hash shown under the title with a copy button. @property */
  code: string = "";

  #timer = 0;

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#timer);
    this.#reset();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#syncCode();
  }

  #syncCode(): void {
    let line = this.querySelector<HTMLElement>(':scope > [data-fp-part="code-line"]');
    if (!this.code) {
      line?.remove();
      return;
    }
    if (!line) {
      line = this.#createLine();
      this.insertBefore(line, this.querySelector(':scope > [slot="description"]'));
    }
    const button = line.querySelector("button");
    const text = line.querySelector('[data-fp-part="code-text"]');
    if (button) setAttr(button, "aria-label", `Copy ${this.code}`);
    if (text) setText(text, this.code);
  }

  #createLine(): HTMLElement {
    const line = document.createElement("div");
    line.setAttribute("data-fp-part", "code-line");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-fp-part", "code");
    button.addEventListener("click", () => void this.#copy());
    const text = document.createElement("span");
    text.setAttribute("data-fp-part", "code-text");
    button.append(text);
    for (const name of ["copy", "check", "warning"]) {
      const icon = document.createElement("fp-icon");
      icon.setAttribute("name", name);
      button.append(icon);
    }
    const status = document.createElement("span");
    status.setAttribute("data-fp-part", "status");
    status.setAttribute("role", "status");
    line.append(button, status);
    return line;
  }

  async #copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.code);
    } catch {
      if (!this.isConnected) return;
      this.#flash("data-failed", "Couldn't copy");
      return;
    }
    if (!this.isConnected) return;
    this.#flash("data-copied", "Copied");
    emit(this, "code-copy");
  }

  #flash(attribute: "data-copied" | "data-failed", message: string): void {
    this.#reset();
    this.toggleAttribute(attribute, true);
    const status = this.querySelector('[data-fp-part="status"]');
    if (status) status.textContent = message;
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(() => this.#reset(), 1500);
  }

  #reset(): void {
    this.removeAttribute("data-copied");
    this.removeAttribute("data-failed");
    const status = this.querySelector('[data-fp-part="status"]');
    if (status) status.textContent = "";
  }
}

FpPageTitle.define();
