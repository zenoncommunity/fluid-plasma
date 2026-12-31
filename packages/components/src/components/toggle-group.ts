/**
 * Registers `<fp-toggle-button>` and `<fp-toggle-group>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCheck } from "@znn/fp-icons/icons/check.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { emit } from "../runtime/events.ts";
import { devWarn, FpBase } from "../runtime/fp-base.ts";
import { mountLiquidChips, type LiquidChipsHandle } from "../runtime/motion/liquid-neck.ts";
import { mountLiquidToggle, type LiquidToggleHandle } from "../runtime/motion/liquid-toggle.ts";
import { mountSplashToggle } from "../runtime/motion/splash-toggle.ts";
import { ensureGlyph, ensurePart, removePart, setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconCheck]);

const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
const MAX_CHIPS = 3;
const MAX_TOTAL = 99;

/**
 * A button that stays pressed. Inside `fp-toggle-group` the group owns its
 * pressed state.
 *
 * Anatomy from `01.06 Toggle button` in `design/fluid-plasma.figcraft`.
 *
 * A lone toggle without text is a circle and fills with a splash. The fill
 * follows D3 Liquid Fill Gauge by Curtis Bratton (BSD 2-Clause,
 * https://gist.github.com/brattonc/5e5ce9beee483220e2f6). The pop and ring
 * follow mo.js icon animations by Oleg Solomka, Codrops (MIT,
 * https://tympanus.net/codrops/2016/02/23/icon-animations-powered-by-mo-js/).
 * No code was copied.
 *
 * @event change - Fired when a lone toggle flips. `detail.pressed` and `detail.value`.
 * @slot - The text of the button.
 */
export class FpToggleButton extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-toggle-button";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "pressed",
    "disabled",
    "size",
    "icon",
    "label",
    "value",
    "count",
  ];

  /** Whether the toggle is on. @property */
  pressed: boolean = false;
  /** Prevents toggling. @property */
  disabled: boolean = false;
  /** Height: 40px or 32px. In a group the items are 36px or a compact 24px. @property */
  size: "s" | "m" = "m";
  /** Name of an fp-icon shown before the text. @property */
  icon: string = "";
  /** Accessible name for an icon-only toggle. @property */
  label: string = "";
  /** Value reported by the group. Defaults to the text. @property */
  value: string = "";
  /** For filter chips: how much selecting removes from the group total. @property */
  count: string = "";

  #observer: MutationObserver | null = null;
  #liquid: LiquidToggleHandle | null = null;
  #liquidControl: HTMLElement | null = null;
  #liquidMount: typeof mountLiquidToggle | null = null;

  /** The value the group reports. */
  get key(): string {
    return this.value || this.getAttribute("value") || this.caption || this.label;
  }

  /** The visible text. */
  get caption(): string {
    const inner = this.querySelector('[data-fp-part="text"]');
    return (inner ?? this).textContent?.trim() ?? "";
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#observer = new MutationObserver((records) => {
      if (records.some((record) => this.#changesContent(record))) this.#sync();
    });
    this.#observer.observe(this, { childList: true, characterData: true, subtree: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#dropLiquid();
  }

  #changesContent(record: MutationRecord): boolean {
    if (record.target === this) {
      return (
        !this.querySelector(':scope > [data-fp-part="control"]') ||
        [...record.addedNodes, ...record.removedNodes].some(
          (node) =>
            !(node instanceof Element) ||
            (!node.hasAttribute("data-fp-part") && node.localName !== "canvas"),
        )
      );
    }
    const target = record.target instanceof Element ? record.target : record.target.parentElement;
    const text = target?.closest('[data-fp-part="text"]');
    return text?.parentElement?.parentElement === this;
  }

  #dropLiquid(): void {
    this.#liquid?.dispose();
    this.#liquid = null;
    this.#liquidControl = null;
    this.#liquidMount = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.caption && !this.label) this.warnMissingAccessibleName();
  }

  #sync(): void {
    if (!this.isConnected) return;
    const control = ensurePart(this, "button", "control");
    control.type = "button";
    const text = ensurePart(control, "span", "text");
    adoptChildren(this, () => text);
    if (this.icon) {
      const glyph = ensureGlyph(control, "lead", this.icon);
      if (control.firstElementChild !== glyph) control.prepend(glyph);
    } else {
      removePart(control, "lead");
    }
    if (this.pressed && this.caption) {
      const check = ensureGlyph(control, "check", "check");
      if (control.lastElementChild !== check) control.append(check);
    } else {
      removePart(control, "check");
    }
    const off =
      this.disabled || (this.closest("fp-toggle-group")?.hasAttribute("disabled") ?? false);
    if (control.disabled !== off) control.disabled = off;
    setAttr(control, "aria-pressed", String(this.pressed));
    setAttr(control, "aria-label", this.label || null);
    const lone = !this.closest("fp-toggle-group");
    const round = lone && !this.caption;
    setAttr(this, "data-round", round ? "true" : null);
    if (!lone || off) {
      this.#dropLiquid();
      return;
    }
    const mount = round ? mountSplashToggle : mountLiquidToggle;
    if (this.#liquid && this.#liquidControl === control && this.#liquidMount === mount) {
      this.#liquid.setPressed(this.pressed);
      return;
    }
    this.#dropLiquid();
    this.#liquidControl = control;
    this.#liquidMount = mount;
    this.#liquid = mount(this, control, this.pressed);
  }

  #onClick = (event: Event): void => {
    if (this.disabled || this.closest("fp-toggle-group")) return;
    if (!(event.target as Element).closest('[data-fp-part="control"]')) return;
    this.pressed = !this.pressed;
    this.#sync();
    emit(this, "change", { detail: { pressed: this.pressed, value: this.key } });
  };
}

FpToggleButton.define();

/**
 * A set of `fp-toggle-button`s that picks one value or several. `chips` turns
 * up to three of them into filter chips that neck into a running total.
 *
 * Anatomy from `01.07 Toggle group` in `design/fluid-plasma.figcraft`; chip
 * motion from `spikes/fluid-button`.
 *
 * @event change - Fired when the selection changes. `detail.value` and `detail.values`.
 * @slot - The `fp-toggle-button` elements.
 */
export class FpToggleGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-toggle-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "value",
    "selection",
    "variant",
    "label",
    "disabled",
    "total",
    "unit",
  ];

  /** Selected values, comma separated. @property */
  value: string = "";
  /** One choice or any number. @property */
  selection: "single" | "multiple" = "single";
  /** An ink segment, or liquid filter chips. @property */
  variant: "segment" | "chips" = "segment";
  /** Accessible name of the group. @property */
  label: string = "Options";
  /** Disables every toggle. @property */
  disabled: boolean = false;
  /** For chips: the count before any filter, at most 99. @property */
  total: string = "0";
  /** For chips: what the total counts. @property */
  unit: string = "items";

  #chips: LiquidChipsHandle | null = null;
  #resize: ResizeObserver | null = null;
  #signature = "";
  #seeded = false;
  #applied: string | null = null;
  #silent = false;
  #syncing = false;
  #waitingUpgrade = false;
  #thumbBox = "";
  #observer: MutationObserver | null = null;

  /** Selected values in document order. */
  get values(): string[] {
    return this.#buttons()
      .filter((button) => button.pressed)
      .map((button) => button.key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.#observer = new MutationObserver((records) => {
      if (!this.#syncing && records.some((record) => this.#concerns(record))) this.#sync();
    });
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["pressed", "disabled", "count", "value", "size"],
    });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    this.#dropChips();
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    if (!this.#thumbBox && this.variant !== "chips" && this.selection === "single") {
      queueMicrotask(() => this.#sync());
    }
  }

  #concerns(record: MutationRecord): boolean {
    const target = record.target as Element;
    if (target === this) {
      if (record.type !== "childList") return false;
      return [...record.addedNodes, ...record.removedNodes].some(
        (node) => !(node instanceof Element) || !node.hasAttribute("data-fp-part"),
      );
    }
    return record.type === "attributes" && target.parentElement === this;
  }

  #buttons(): FpToggleButton[] {
    return [...this.querySelectorAll<FpToggleButton>(":scope > fp-toggle-button")];
  }

  #sync(): void {
    if (!this.isConnected) return;
    const buttons = this.#buttons();
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    if (!buttons.length) return;
    if (buttons.some((button) => !(button instanceof FpToggleButton))) {
      if (!this.#waitingUpgrade) {
        this.#waitingUpgrade = true;
        void customElements.whenDefined(FpToggleButton.tagName).then(() => {
          this.#waitingUpgrade = false;
          if (this.isConnected) this.#sync();
        });
      }
      return;
    }

    const prevSyncing = this.#syncing;
    this.#syncing = true;
    try {
      if (this.value !== this.#applied) {
        if (this.value || this.#seeded) {
          const wanted = new Set(
            this.selection === "multiple"
              ? this.value.split(",").filter(Boolean)
              : this.value
                ? [this.value]
                : [],
          );
          for (const button of buttons) this.#press(button, wanted.has(button.key));
        }
        this.#seeded = true;
      }
      if (this.selection === "single") {
        const [, ...extra] = buttons.filter((button) => button.pressed);
        for (const button of extra) this.#press(button, false);
      }
      const nextValue = buttons
        .filter((button) => button.pressed)
        .map((button) => button.key)
        .join(",");
      this.#applied = nextValue;
      if (this.value !== nextValue) this.value = nextValue;

      if (this.variant === "chips") {
        this.#clearThumb();
        this.#syncChips(buttons);
        return;
      }
      this.#dropChips();
      this.#rove(buttons);
      this.#syncThumb(buttons);
    } finally {
      this.#syncing = prevSyncing;
    }
  }

  #clearThumb(): void {
    this.#resize?.disconnect();
    this.#resize = null;
    this.#thumbBox = "";
    this.removeAttribute("data-fluid-thumb");
    this.querySelector(':scope > [data-fp-part="thumb"]')?.remove();
  }

  #syncThumb(buttons: FpToggleButton[]): void {
    if (!this.isConnected || this.variant === "chips" || this.selection !== "single") {
      this.#clearThumb();
      return;
    }
    const active = buttons.find((button) => button.pressed);
    if (!active) {
      this.#clearThumb();
      return;
    }
    if (!this.#resize) {
      this.#resize = new ResizeObserver(() => this.#syncThumb(this.#buttons()));
      this.#resize.observe(this);
    }
    let thumb = this.querySelector<HTMLElement>(':scope > [data-fp-part="thumb"]');
    const fresh = !thumb;
    if (!thumb) {
      thumb = document.createElement("span");
      thumb.setAttribute("data-fp-part", "thumb");
      thumb.setAttribute("aria-hidden", "true");
      this.prepend(thumb);
    }
    const left = active.offsetLeft;
    const top = active.offsetTop;
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (!width || !height) return;
    const box = `${left},${top},${width},${height}`;
    if (!fresh && box === this.#thumbBox) return;
    this.#thumbBox = box;
    if (fresh) thumb.style.transition = "none";
    thumb.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    thumb.style.inlineSize = `${width}px`;
    thumb.style.blockSize = `${height}px`;
    if (fresh) {
      void thumb.offsetWidth;
      thumb.style.transition = "";
    }
    setAttr(this, "data-fluid-thumb", "true");
  }

  #press(button: FpToggleButton, pressed: boolean): void {
    if (button.pressed === pressed) return;
    button.pressed = pressed;
    button.toggleAttribute("pressed", pressed);
  }

  #rove(buttons: FpToggleButton[], current?: FpToggleButton): void {
    const enabled = buttons.filter((button) => !button.disabled && !this.disabled);
    const held = enabled.find(
      (button) => button.querySelector("button")?.getAttribute("tabindex") === "0",
    );
    const stop = current ?? held ?? enabled.find((button) => button.pressed) ?? enabled[0];
    for (const button of buttons) {
      const control = button.querySelector<HTMLButtonElement>('[data-fp-part="control"]');
      if (!control) continue;
      const off = button.disabled || this.disabled;
      if (control.disabled !== off) control.disabled = off;
      control.tabIndex = button === stop ? 0 : -1;
    }
  }

  #choose(button: FpToggleButton): void {
    const before = this.value;
    const buttons = this.#buttons();
    const prevSyncing = this.#syncing;
    this.#syncing = true;
    try {
      if (this.selection === "single") {
        for (const other of buttons) this.#press(other, other === button);
      } else {
        this.#press(button, !button.pressed);
      }
      const nextValue = buttons
        .filter((item) => item.pressed)
        .map((item) => item.key)
        .join(",");
      this.#applied = nextValue;
      if (this.value !== nextValue) this.value = nextValue;
      this.#rove(buttons, button);
      this.#syncThumb(buttons);
    } finally {
      this.#syncing = prevSyncing;
    }
    if (this.value !== before) this.#announce();
  }

  #announce(): void {
    emit(this, "change", { detail: { value: this.value, values: this.values } });
  }

  #syncChips(buttons: FpToggleButton[]): void {
    if (buttons.length > MAX_CHIPS) {
      devWarn(FpToggleGroup, "filter chips take at most three toggles");
    }
    const shown = buttons.slice(0, MAX_CHIPS);
    const items = shown.map((button) => ({
      name: button.caption || button.label,
      count: Number(button.getAttribute("count") ?? button.count) || 0,
    }));
    const total = Math.min(MAX_TOTAL, Math.max(0, Math.round(Number(this.total) || 0)));
    const signature = JSON.stringify([items, total, this.unit]);
    const stage = ensurePart(this, "div", "stage");
    stage.toggleAttribute("inert", this.disabled);

    if (signature !== this.#signature || !this.#chips) {
      this.#chips?.dispose();
      this.#signature = signature;
      this.#chips = mountLiquidChips(stage, {
        items,
        total,
        unit: this.unit,
        onChange: (selected) => {
          if (this.#silent) return;
          const chosen = new Set(selected);
          shown.forEach((button, index) => {
            const on = chosen.has(items[index]!.name);
            if (this.selection === "single" && on && !button.pressed) {
              this.#pickOne(shown, index);
            } else {
              this.#press(button, on);
            }
          });
          this.value = this.#applied = this.values.join(",");
          this.#announce();
        },
      });
    }
    this.#mirror(shown, items);
  }

  #pickOne(shown: FpToggleButton[], index: number): void {
    shown.forEach((button, other) => this.#press(button, other === index));
    queueMicrotask(() => this.#sync());
  }

  #mirror(shown: FpToggleButton[], items: { name: string }[]): void {
    const handle = this.#chips;
    if (!handle) return;
    this.#silent = true;
    shown.forEach((button, index) => {
      if (handle.selected.includes(items[index]!.name) !== button.pressed) handle.toggle(index);
    });
    this.#silent = false;
  }

  #dropChips(): void {
    this.#chips?.dispose();
    this.#chips = null;
    this.#signature = "";
    removePart(this, "stage");
  }

  #own(target: EventTarget | null): FpToggleButton | null {
    const button = (target as Element | null)?.closest<FpToggleButton>("fp-toggle-button") ?? null;
    return button && button.parentElement === this ? button : null;
  }

  #onClick = (event: Event): void => {
    const button = this.#own(event.target);
    if (!button || button.disabled || this.disabled) return;
    this.#choose(button);
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const button = this.#own(event.target);
    if (!button || !ARROWS.includes(event.key)) return;
    const enabled = this.#buttons().filter((item) => !item.disabled);
    if (!enabled.length) return;
    event.preventDefault();
    const rtl = getComputedStyle(this).direction === "rtl";
    const forward = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight");
    let next = (enabled.indexOf(button) + (forward ? 1 : -1) + enabled.length) % enabled.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = enabled.length - 1;
    const target = enabled[next]!;
    this.#rove(this.#buttons(), target);
    target.querySelector<HTMLButtonElement>('[data-fp-part="control"]')?.focus();
  };
}

FpToggleGroup.define();
