/**
 * Registers `<fp-input-group>` and exports the corresponding element class.
 *
 * @module
 */

import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { mountDropPopover, type DropPopoverHandle } from "../runtime/motion/drop-popover.ts";
import {
  mountLiquidInputGroup,
  type LiquidInputGroupHandle,
} from "../runtime/motion/liquid-neck.ts";
import { ICON_PATHS } from "../runtime/motion/liquid-note.ts";
import { SpinnerSlot } from "../runtime/motion/spinner-slot.ts";
import { setText } from "../runtime/parts.ts";

const GROUP_FIELDS = ":scope > :is(input, fp-input, fp-search-box)";
const GROUP_ACTIONS = ":scope > :is(button, fp-button, fp-icon-button)";
const GROUP_LIQUID_SCALE = 0.75;
const GROUP_COMPACT_FIELD = 200;
const GROUP_SPINNER = 16;
const GROUP_DROP_SPINNER = 22;
const GROUP_SENT_HOLD = 2000;
const GROUP_TIP_RETRACT = 900;
const GROUP_FAILED = "Something went wrong";
const SVG = "http://www.w3.org/2000/svg";

let inputGroups = 0;

/** Arrangement of the field and its action. */
export type FpInputGroupAppearance = "dispersed" | "coalesced";
/** Progress of a submission from the input group. */
export type FpInputGroupState = "idle" | "pending" | "done" | "error";

function glyph(name: "check" | "checkCircle"): SVGSVGElement {
  const icon = document.createElementNS(SVG, "svg");
  icon.setAttribute("viewBox", "0 0 256 256");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", ICON_PATHS[name]);
  icon.append(path);
  return icon;
}

/** The check that replaces the action's label once a send succeeded. */
function sentMark(): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "sent";
  mark.setAttribute("aria-hidden", "true");
  mark.append(glyph("check"));
  return mark;
}

function actionLabel(button: Element): string {
  const own = [...button.childNodes].filter(
    (node) => !(node instanceof Element && node.matches(".sent, .busy")),
  );
  const text = own.map((node) => node.textContent).join("");
  return button.getAttribute("aria-label") || text.trim();
}

/**
 * One field and its action in a row.
 *
 * `dispersed` keeps them apart. With a native `<input>` child the action is a
 * liquid drop that leaves the field on focus, is swallowed again on blur while
 * empty, and pours back in on send. `coalesced` joins them into one ink bar.
 * Under reduced motion, or without WebGL2, the row stays still.
 *
 * A send shows the `done` word and returns to rest. A `send` listener that sets
 * `state="pending"` or `loading` holds it on a spinner until the work reports
 * `state="done"` or sets `error`.
 *
 * Anatomy from `02.07 Input group` in `design/fluid-plasma.figcraft`.
 *
 * @slot - A field (`<input>` or `fp-input`) and an optional action.
 * @event send - The action ran, or Enter was pressed, while a native `<input>` child held a value.
 */
export class FpInputGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-input-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "appearance",
    "compact",
    "disabled",
    "done",
    "error",
    "loading",
    "required",
    "state",
  ];

  /** Visual grouping of the field and its actions. @property */
  appearance: FpInputGroupAppearance = "dispersed";
  /** Draws a shorter dispersed field, for narrow columns. Read when the element connects. @property */
  compact: boolean = false;
  /** Disables the field and the action. @property */
  disabled: boolean = false;
  /** Word shown and announced once a send succeeded. @property */
  done: string = "Sent";
  /** Error message below the row; marks a native input invalid. @property */
  error: string = "";
  /** Shows a spinner in the action and holds it. @property */
  loading: boolean = false;
  /** Requires a value before the form submits. @property */
  required: boolean = false;
  /** Where the send stands. `done` returns to `idle` on its own. @property */
  state: FpInputGroupState = "idle";

  #messageId = `fp-input-group-${++inputGroups}-error`;
  #message: HTMLParagraphElement | null = null;
  #row: HTMLDivElement | null = null;
  #liquid: LiquidInputGroupHandle | null = null;
  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #applied = new WeakMap<Element, Set<string>>();
  #spinner = new SpinnerSlot();
  #status: HTMLSpanElement | null = null;
  #tip: HTMLDivElement | null = null;
  #popover: DropPopoverHandle | null = null;
  #liquidDone = "";
  #sending = false;
  #played = false;
  #synced = false;
  #error = "";
  #timer = 0;
  #tipTimer = 0;
  #marginRaf = 0;

  /** `hidden`, `born` or `sending` while the liquid action runs, otherwise null. */
  get phase(): string | null {
    return this.#liquid?.phase ?? null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeydown);
    this.addEventListener("input", this.#onInput);
    this.#observer = new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node !== this.#row &&
              node !== this.#message &&
              node !== this.#status &&
              node !== this.#tip,
          ),
        )
      ) {
        this.#sync();
      }
    });
    this.#observer.observe(this, { childList: true });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeydown);
    this.removeEventListener("input", this.#onInput);
    this.#observer?.disconnect();
    this.#observer = null;
    window.clearTimeout(this.#timer);
    this.#timer = 0;
    this.#unmountLiquid();
    this.#dropTip();
    this.#spinner.dispose();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  get #busy(): boolean {
    return !this.disabled && (this.loading || this.state === "pending");
  }

  get #sent(): boolean {
    return !this.disabled && !this.#busy && !this.#failed && this.state === "done";
  }

  get #failed(): boolean {
    return Boolean(this.error) || this.state === "error";
  }

  #sync(): void {
    if (!this.isConnected) return;
    this.#wrap();
    const row = this.#row;
    if (!row) return;
    const input = row.querySelector<HTMLInputElement>(":scope > input");
    this.#release();
    this.#syncLiquid(row, input);
    this.#syncStates(row, input);
    this.#syncPlayback();
    this.#syncMessage(input);
    this.#syncResult();
    this.#synced = true;
  }

  /** A new error ends a send in flight; an error or `disabled` cancels the done word. */
  #release(): void {
    const fresh = this.#synced && Boolean(this.error) && this.error !== this.#error;
    this.#error = this.error;
    if (this.state === "pending" && fresh) this.state = "idle";
    if (this.state === "done" && (this.disabled || this.error)) this.state = "idle";
  }

  #wrap(): void {
    const loose = Array.from(this.children).filter(
      (child) =>
        child !== this.#row &&
        child !== this.#message &&
        child !== this.#status &&
        child !== this.#tip,
    );
    if (loose.length === 0) return;
    this.#row ??= Object.assign(document.createElement("div"), { className: "row" });
    if (this.#row.parentElement !== this) this.prepend(this.#row);
    this.#row.append(...loose);
  }

  #syncLiquid(row: HTMLDivElement, input: HTMLInputElement | null): void {
    const wanted = this.appearance === "dispersed" && !!input && !this.disabled;
    if (!wanted || this.#liquidDone !== this.done) this.#unmountLiquid();
    if (!wanted || this.#liquid) return;
    const button = row.querySelector(":scope > button");
    this.#liquidDone = this.done;
    const liquid = mountLiquidInputGroup(row, {
      maxScale: GROUP_LIQUID_SCALE,
      fieldWidth: this.compact ? GROUP_COMPACT_FIELD : undefined,
      label: (button && actionLabel(button)) || "Send",
      done: this.done,
      controlled: true,
      trim: true,
      onSend: (value) => this.#report(value),
      onSettle: () => {
        if (this.#liquid !== liquid || this.state !== "done") return;
        this.state = "idle";
        this.#sync();
      },
    });
    this.#liquid = liquid;
    this.#resize = new ResizeObserver(() => {
      cancelAnimationFrame(this.#marginRaf);
      this.#marginRaf = requestAnimationFrame(() => {
        if (!this.isConnected || !this.#liquid) return;
        const [top, bottom] = this.#liquid.bleed;
        const block = top || bottom ? `${-top}px ${-bottom}px` : "";
        const drawn = input.offsetParent === row;
        const action = row.querySelector<HTMLElement>("button");
        const left = drawn ? parseFloat(input.style.left) || 0 : 0;
        const right =
          drawn && left && action
            ? parseFloat(row.style.width) -
              parseFloat(action.style.left) -
              parseFloat(action.style.width)
            : 0;
        const mLeft = left ? `${-left}px` : "";
        const mRight = right ? `${-right}px` : "";
        if (row.style.marginBlock !== block) row.style.marginBlock = block;
        if (row.style.marginLeft !== mLeft) row.style.marginLeft = mLeft;
        if (row.style.marginRight !== mRight) row.style.marginRight = mRight;
      });
    });
    this.#resize.observe(row);
  }

  #unmountLiquid(): void {
    cancelAnimationFrame(this.#marginRaf);
    this.#marginRaf = 0;
    this.#resize?.disconnect();
    this.#resize = null;
    const liquid = this.#liquid;
    this.#liquid = null;
    liquid?.dispose();
    this.#row?.style.removeProperty("margin-block");
    this.#row?.style.removeProperty("margin-left");
    this.#row?.style.removeProperty("margin-right");
    if (!this.#played) return;
    this.#played = false;
    if (this.state === "done") this.state = "idle";
  }

  #syncStates(row: HTMLDivElement, input: HTMLInputElement | null): void {
    const busy = this.#busy;
    const sent = this.#sent && !this.#liquid;
    for (const field of row.querySelectorAll(GROUP_FIELDS)) {
      this.#apply(field, "disabled", this.disabled);
      this.#apply(field, "required", this.required);
    }
    for (const action of row.querySelectorAll<HTMLElement>(GROUP_ACTIONS)) {
      const native = action.localName === "button";
      const focused = document.activeElement;
      if (busy && focused && action.contains(focused) && focused.matches(":focus-visible")) {
        input?.focus({ preventScroll: true });
      }
      this.#apply(action, "disabled", this.disabled || busy);
      this.#apply(action, native ? "data-loading" : "loading", busy);
      this.#syncMark(action, sent);
      if (!native) {
        void (action as { updateComplete?: Promise<unknown> } & Element).updateComplete?.then(() =>
          this.#syncMark(action, this.#sent && !this.#liquid),
        );
        continue;
      }
      this.#apply(action, "aria-busy", busy, "true");
      let slot = action.querySelector(":scope > .busy");
      if (busy && !slot) {
        slot = Object.assign(document.createElement("span"), { className: "busy" });
        slot.setAttribute("aria-hidden", "true");
        action.append(slot);
      }
      this.#spinner.sync(busy ? slot : null, {
        variant: "moon",
        tone: "on-accent",
        size: this.#liquid ? GROUP_DROP_SPINNER : GROUP_SPINNER,
      });
      if (!busy) slot?.remove();
    }
    if (!input) return;
    this.#apply(input, "readonly", busy && this.#sending);
    const invalid = this.#failed;
    this.#apply(input, "aria-invalid", invalid, "true");
    this.#apply(input, "aria-describedby", invalid, this.#messageId);
    input.classList.toggle("fp-error-ring--ink", invalid && this.appearance === "dispersed");
  }

  #syncMark(action: HTMLElement, sent: boolean): void {
    const control = action.localName === "button" ? action : action.querySelector("button");
    if (!control) return;
    let mark = control.querySelector<HTMLElement>(":scope > .sent");
    if (this.#liquid) {
      mark?.remove();
    } else {
      if (!mark) control.append((mark = sentMark()));
      mark.toggleAttribute("data-on", sent);
    }
    this.#apply(control, "data-sent", sent);
    this.#apply(control, "aria-disabled", sent, "true");
  }

  #syncPlayback(): void {
    const liquid = this.#liquid;
    if (!liquid) return;
    liquid.busy(this.#busy);
    const sent = this.#sent;
    if (sent && !this.#played) {
      this.#played = true;
      liquid.sent();
    } else if (!sent) {
      this.#played = false;
    }
  }

  #syncResult(): void {
    const sent = this.#sent;
    this.setState(
      this.disabled
        ? "disabled"
        : this.#busy
          ? "pending"
          : sent
            ? "done"
            : this.#failed
              ? "error"
              : "idle",
    );
    if (!this.#busy) this.#sending = false;
    if (!this.#status) {
      this.#status = Object.assign(document.createElement("span"), { className: "status" });
      this.#status.setAttribute("role", "status");
      this.append(this.#status);
    }
    setText(this.#status, sent && !this.#liquid ? this.done : "");
    this.#syncTip(sent && !this.#liquid);
    if (!sent || this.#liquid) {
      window.clearTimeout(this.#timer);
      this.#timer = 0;
      return;
    }
    this.#timer ||= window.setTimeout(() => {
      this.#timer = 0;
      if (this.state !== "done") return;
      this.state = "idle";
      this.#sync();
    }, GROUP_SENT_HOLD);
  }

  /** The liquid action draws its own note; every other row drops the same one from a popover. */
  #syncTip(sent: boolean): void {
    if (this.#liquid) return this.#dropTip();
    if (!sent) {
      if (!this.#popover && !this.#tip) return;
      this.#popover?.close();
      if (!this.#popover || this.#popover.mode === "static") {
        this.#dropTip();
      } else if (!this.#tipTimer) {
        this.#tipTimer = window.setTimeout(() => this.#dropTip(), GROUP_TIP_RETRACT);
      }
      return;
    }
    window.clearTimeout(this.#tipTimer);
    this.#tipTimer = 0;
    const row = this.#row!;
    if (!this.#tip) {
      this.#tip = document.createElement("div");
      this.#tip.className = "tip";
      this.#tip.setAttribute("aria-hidden", "true");
      const note = document.createElement("span");
      note.className = "note";
      note.append(glyph("checkCircle"), document.createElement("span"));
      this.#tip.append(note);
      this.append(this.#tip);
    }
    const note = this.#tip.querySelector<HTMLElement>(".note")!;
    setText(note.lastElementChild!, this.done);
    this.#popover ??= mountDropPopover(row, note, {
      container: this.#tip,
      variant: "fall",
      corner: 16,
      wire: false,
      describing: true,
    });
    this.#popover.open();
  }

  #dropTip(): void {
    window.clearTimeout(this.#tipTimer);
    this.#tipTimer = 0;
    this.#popover?.dispose();
    this.#popover = null;
    this.#tip?.remove();
    this.#tip = null;
  }

  #apply(element: Element, name: string, on: boolean, value = ""): void {
    const mine = this.#applied.get(element) ?? new Set<string>();
    this.#applied.set(element, mine);
    if (on && !element.hasAttribute(name)) {
      element.setAttribute(name, value);
      mine.add(name);
    } else if (!on && mine.delete(name)) {
      element.removeAttribute(name);
    }
  }

  #syncMessage(input: HTMLInputElement | null): void {
    const text = this.error || (this.state === "error" ? GROUP_FAILED : "");
    input?.setCustomValidity(this.error);
    if (!text) {
      this.#message?.remove();
      this.#message = null;
      return;
    }
    if (!this.#message) {
      this.#message = document.createElement("p");
      this.#message.className = "message";
      this.#message.id = this.#messageId;
      if (this.#synced) this.#message.setAttribute("role", "alert");
    }
    setText(this.#message, text);
    if (this.lastElementChild !== this.#message) this.append(this.#message);
  }

  #report(value: string): void {
    if (this.state !== "idle") this.state = "idle";
    emit(this, "send", { detail: { value } });
    if (this.state === "idle" && !this.loading && !this.error && !this.disabled) {
      this.state = "done";
    }
    this.#sending = this.#busy;
    this.#sync();
  }

  #send(): void {
    if (this.#liquid || this.disabled || this.#busy || this.#sent) return;
    const input = this.#row?.querySelector<HTMLInputElement>(":scope > input");
    if (!input) return;
    if (input.value) this.#report(input.value);
    else input.focus();
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const action = target.closest("fp-button, fp-icon-button") ?? target.closest("button");
    if (action && action.parentElement === this.#row) this.#send();
  };

  #onKeydown = (event: KeyboardEvent): void => {
    const input = event.target as Element;
    if (event.key !== "Enter" || event.isComposing || input.localName !== "input") return;
    if (this.#liquid) event.preventDefault();
    else if (!event.repeat) this.#send();
  };

  #onInput = (): void => {
    if (this.state !== "done" && this.state !== "error") return;
    if (this.#liquid && this.state === "done") return;
    this.state = "idle";
    this.#sync();
  };
}

FpInputGroup.define();
