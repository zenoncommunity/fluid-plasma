/**
 * Registers `<fp-file-input>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconFile } from "@znn/fp-icons/icons/file.ts";
import { iconUploadSimple } from "@znn/fp-icons/icons/upload-simple.ts";
import { iconX } from "@znn/fp-icons/icons/x.ts";
import { createDragSpring, type DragSpring } from "../runtime/drag-spring.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { internals, setFormValue, setValidity } from "../runtime/internals.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpSpinner } from "./spinner.ts";

FpIcon.provide([iconFile, iconUploadSimple, iconX]);

const SINK_MS = 520;

let fileInputs = 0;

function accepts(file: File, accept: string): boolean {
  const rules = accept
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);
  if (!rules.length) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

function readable(bytes: number): string {
  if (bytes >= 1048576) return `${Number((bytes / 1048576).toFixed(1))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Picks files by browsing or dropping them. While a file is held over the
 * field a drop gathers under it, and sinks into the icon when let go.
 *
 * Anatomy from `02.06 File input` in `design/fluid-plasma.figcraft`; motion
 * from `spikes/fluid-button/parts.js`.
 *
 * @event change - Fired when the files change. `detail.files`.
 */
export class FpFileInput extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-file-input";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "name",
    "label",
    "help",
    "error",
    "mode",
    "accept",
    "multiple",
    "limit",
    "disabled",
    "required",
    "optional",
    "loading",
  ];
  /** Opts this custom element into native form association. */
  static formAssociated: boolean = true;

  /** Name sent with the form. @property */
  name: string = "";
  /** Visible label above the field. @property */
  label: string = "";
  /** Hint shown below the field. @property */
  help: string = "";
  /** Error message; marks the field invalid while set. @property */
  error: string = "";
  /** One row, or a tall target. @property */
  mode: "field" | "dropzone" = "field";
  /** Accepted extensions and types, as for a native file input. @property */
  accept: string = "";
  /** Keeps several files. @property */
  multiple: boolean = false;
  /** Largest file in bytes. @property */
  limit: string = "";
  /** Prevents picking and leaves the files out of the form. @property */
  disabled: boolean = false;
  /** Requires a file before the form submits. @property */
  required: boolean = false;
  /** Marks the field as optional beside its label. @property */
  optional: boolean = false;
  /** Shows that the picked files are being read or sent. @property */
  loading: boolean = false;

  #id = `fp-file-${++fileInputs}`;
  #files: File[] = [];
  #rejected: { name: string; why: string } | null = null;
  #depth = 0;
  #over = false;
  #formDisabled = false;
  #at = { x: 0, y: 0, size: 1 };
  #follow: DragSpring[] = [];
  #sink: Animation | null = null;
  #listFiles: File[] | null = null;
  #listOff: boolean | null = null;

  /** The files held now. */
  get files(): File[] {
    return [...this.#files];
  }

  /** Form that owns this control, if any. */
  get form(): HTMLFormElement | null {
    return internals(this)?.form ?? null;
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("change", this.#onNativeChange, true);
    this.addEventListener("dragenter", this.#onDragEnter);
    this.addEventListener("dragover", this.#onDragOver);
    this.addEventListener("dragleave", this.#onDragLeave);
    this.addEventListener("drop", this.#onDrop);
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("change", this.#onNativeChange, true);
    this.removeEventListener("dragenter", this.#onDragEnter);
    this.removeEventListener("dragover", this.#onDragOver);
    this.removeEventListener("dragleave", this.#onDragLeave);
    this.removeEventListener("drop", this.#onDrop);
    for (const spring of this.#follow) spring.stop();
    this.#follow = [];
    this.#sink?.cancel();
    this.#sink = null;
    this.removeAttribute("data-sinking");
    this.#depth = 0;
    this.#over = false;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label && !this.getAttribute("aria-label")) this.warnMissingAccessibleName();
  }

  /** Restores the initial field state when its form resets. */
  formResetCallback(): void {
    this.clear();
  }

  /** Applies the disabled state inherited from the form or fieldset. */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#sync();
  }

  /** Forgets every file. */
  clear(): void {
    this.#files = [];
    this.#rejected = null;
    this.#sync();
  }

  /** Takes files as if they had been picked. */
  take(list: ArrayLike<File>): void {
    const incoming = [...Array.from(list)].slice(0, this.multiple ? undefined : 1);
    if (!incoming.length || this.#off) return;
    const limit = Number(this.limit);
    this.#rejected = null;
    const good = incoming.filter((file) => {
      let why = "";
      if (!accepts(file, this.accept)) why = "Not an accepted file";
      else if (limit > 0 && file.size > limit) why = `Larger than ${readable(limit)}`;
      if (why) this.#rejected = { name: file.name, why };
      return !why;
    });
    if (good.length) this.#files = this.multiple ? [...this.#files, ...good] : good;
    else if (!this.multiple) this.#files = [];
    this.#sync();
    emit(this, "change", { detail: { files: this.files } });
  }

  get #off(): boolean {
    return this.disabled || this.#formDisabled;
  }

  get #phase(): "over" | "loading" | "error" | "filled" | "empty" {
    if (this.#over) return "over";
    if (this.loading) return "loading";
    if (this.#rejected || this.error) return "error";
    return this.#files.length ? "filled" : "empty";
  }

  #sync(): void {
    if (!this.isConnected) return;
    const id = this.#id;
    const labelRow = ensurePart(this, "div", "label-row");
    if (this.firstElementChild !== labelRow) this.prepend(labelRow);
    const label = ensurePart(labelRow, "span", "label");
    label.id = `${id}-label`;
    setText(label, this.label);
    if (this.optional) setText(ensurePart(labelRow, "span", "optional"), "Optional");
    else removePart(labelRow, "optional");

    const box = ensurePart(this, "div", "box");
    const blob = ensurePart(box, "span", "blob");
    blob.setAttribute("aria-hidden", "true");
    const art = ensurePart(box, "span", "art");
    const copy = ensurePart(box, "span", "copy");
    const title = ensurePart(copy, "span", "title");
    title.id = `${id}-title`;
    const hint = ensurePart(copy, "span", "hint");
    const browse = ensurePart(box, "button", "browse");
    const picker = ensurePart(box, "input", "picker");
    const phase = this.#phase;
    const first = this.#files[0];
    const name =
      this.multiple && this.#files.length > 1 ? `${this.#files.length} files` : first?.name;
    const size = this.#files.reduce((sum, file) => sum + file.size, 0);
    const wide = this.mode === "dropzone";

    this.#syncArt(art, phase);
    const idle = wide ? "Drop a file" : "Choose a file";
    setText(
      title,
      phase === "over"
        ? "Drop to add"
        : phase === "loading"
          ? `Reading ${name ?? "file"}`
          : phase === "error"
            ? (this.#rejected?.name ?? name ?? idle)
            : (name ?? idle),
    );
    setText(
      hint,
      phase === "filled" ? readable(size) : phase === "empty" && wide ? "or click to browse" : "",
    );

    browse.type = "button";
    browse.disabled = this.#off || this.loading;
    setAttr(browse, "aria-label", "Choose a file");
    setAttr(browse, "aria-describedby", `${id}-label ${id}-title ${id}-message`);
    picker.type = "file";
    picker.tabIndex = -1;
    picker.setAttribute("aria-hidden", "true");
    picker.accept = this.accept;
    picker.multiple = this.multiple;

    if (!this.multiple && (phase === "filled" || phase === "error") && (first || this.#rejected)) {
      const clear = ensurePart(box, "button", "clear");
      clear.type = "button";
      clear.disabled = this.#off;
      setAttr(clear, "aria-label", "Remove file");
      ensureGlyph(clear, "glyph", "x");
    } else {
      removePart(box, "clear");
    }
    this.#syncList();

    const message = ensurePart(this, "p", "message");
    message.id = `${id}-message`;
    message.setAttribute("aria-live", "polite");
    const failure = this.error || this.#rejected?.why || "";
    setText(message, failure || this.help);
    message.toggleAttribute("data-error", Boolean(failure));
    if (this.lastElementChild !== message) this.append(message);

    this.setState(phase);
    this.toggleAttribute("data-off", this.#off);
    setAttr(this, "role", "group");
    setAttr(this, "aria-labelledby", this.label ? label.id : null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);
    this.#syncForm(browse, failure);
  }

  #syncArt(art: HTMLElement, phase: string): void {
    if (phase === "loading") {
      if (art.querySelector(FpSpinner.tagName)) return;
      const spinner = document.createElement(FpSpinner.tagName);
      spinner.setAttribute("variant", "moon");
      art.replaceChildren(spinner);
      return;
    }
    art.querySelector(FpSpinner.tagName)?.remove();
    ensureGlyph(art, "glyph", phase === "filled" ? "file" : "upload-simple");
  }

  #syncList(): void {
    if (!this.multiple || !this.#files.length) {
      this.#listFiles = null;
      this.#listOff = null;
      removePart(this, "list");
      return;
    }
    if (this.#listFiles === this.#files && this.#listOff === this.#off) return;
    this.#listFiles = this.#files;
    this.#listOff = this.#off;
    const list = ensurePart(this, "ul", "list");
    list.replaceChildren(
      ...this.#files.map((file, index) => {
        const row = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = file.name;
        const size = document.createElement("small");
        size.textContent = readable(file.size);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.dataset.index = String(index);
        remove.disabled = this.#off;
        remove.setAttribute("aria-label", `Remove ${file.name}`);
        ensureGlyph(remove, "glyph", "x");
        row.append(name, size, remove);
        return row;
      }),
    );
  }

  #syncForm(anchor: HTMLElement, failure: string): void {
    if (this.#off || !this.#files.length || !this.name) setFormValue(this, null);
    else {
      const data = new FormData();
      for (const file of this.#files) data.append(this.name, file);
      setFormValue(this, data);
    }
    if (this.#off) setValidity(this, {});
    else if (failure) setValidity(this, { customError: true }, failure, anchor);
    else if (this.required && !this.#files.length) {
      setValidity(this, { valueMissing: true }, "Choose a file", anchor);
    } else setValidity(this, {});
  }

  #blob(): HTMLElement | null {
    return this.querySelector<HTMLElement>('[data-fp-part="blob"]');
  }

  #placeBlob = (): void => {
    const blob = this.#blob();
    if (!blob) return;
    blob.style.transform = `translate(${this.#at.x}px, ${this.#at.y}px) scale(${this.#at.size})`;
  };

  #point(event: DragEvent): [number, number] {
    const box = this.querySelector('[data-fp-part="box"]')!.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }

  #springs(): DragSpring[] {
    if (!this.#follow.length) {
      this.#follow = [
        createDragSpring(
          (x) => {
            this.#at.x = x;
            this.#placeBlob();
          },
          130,
          17,
        ),
        createDragSpring(
          (y) => {
            this.#at.y = y;
            this.#placeBlob();
          },
          130,
          17,
        ),
        createDragSpring(
          (size) => {
            this.#at.size = size / 100;
            this.#placeBlob();
          },
          110,
          20,
        ),
      ];
    }
    return this.#follow;
  }

  #dragging(event: DragEvent): boolean {
    const files = event.dataTransfer?.types.includes("Files");
    const inside = (event.target as Element).closest?.('[data-fp-part="box"]');
    return Boolean(files && inside && !this.#off && !this.loading);
  }

  #onDragEnter = (event: DragEvent): void => {
    if (!this.#dragging(event)) return;
    event.preventDefault();
    if (this.#depth++) return;
    this.#over = true;
    this.#sync();
    const blob = this.#blob();
    if (!blob || prefersReducedMotion()) return;
    this.#sink?.cancel();
    this.#sink = null;
    this.removeAttribute("data-sinking");
    const [x, y] = this.#point(event);
    const [followX, followY, size] = this.#springs();
    followX!.jump(x);
    followY!.jump(y);
    size!.jump(100);
    blob.style.opacity = "1";
  };

  #onDragOver = (event: DragEvent): void => {
    if (!this.#dragging(event)) return;
    event.preventDefault();
    if (prefersReducedMotion()) return;
    const [x, y] = this.#point(event);
    const [followX, followY] = this.#springs();
    followX!.to(x);
    followY!.to(y);
  };

  #onDragLeave = (event: DragEvent): void => {
    if (!this.#over || !this.#dragging(event) || --this.#depth > 0) return;
    this.#depth = 0;
    this.#over = false;
    for (const spring of this.#follow) spring.stop();
    const blob = this.#blob();
    if (blob) blob.style.opacity = "0";
    this.#sync();
  };

  #onDrop = (event: DragEvent): void => {
    if (!this.#dragging(event)) return;
    event.preventDefault();
    this.#depth = 0;
    this.#over = false;
    const files = [...(event.dataTransfer?.files ?? [])];
    const blob = this.#blob();
    const art = this.querySelector('[data-fp-part="art"]');
    if (blob && art && !prefersReducedMotion()) {
      const target = art.getBoundingClientRect();
      const box = this.querySelector('[data-fp-part="box"]')!.getBoundingClientRect();
      const [followX, followY, size] = this.#springs();
      followX!.to(target.left + target.width / 2 - box.left);
      followY!.to(target.top + target.height / 2 - box.top);
      size!.to(15);
      this.setAttribute("data-sinking", "");
      const sink = blob.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], {
        duration: SINK_MS,
      });
      this.#sink = sink;
      const done = (): void => {
        if (this.#sink === sink) {
          this.#sink = null;
          this.removeAttribute("data-sinking");
        }
      };
      sink.onfinish = done;
      sink.oncancel = done;
    }
    if (blob) blob.style.opacity = "0";
    this.take(files);
  };

  #onNativeChange = (event: Event): void => {
    const picker = event.target as HTMLInputElement;
    if (picker.getAttribute("data-fp-part") !== "picker") return;
    event.stopPropagation();
    this.take([...(picker.files ?? [])]);
    picker.value = "";
  };

  #onClick = (event: Event): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!button || button.disabled) return;
    const part = button.getAttribute("data-fp-part");
    if (part === "browse") {
      this.querySelector<HTMLInputElement>('[data-fp-part="picker"]')?.click();
      return;
    }
    if (part === "clear") this.#files = [];
    else if (button.dataset.index !== undefined) {
      this.#files = this.#files.filter((_, i) => i !== Number(button.dataset.index));
    } else return;
    this.#rejected = null;
    this.#sync();
    this.querySelector<HTMLButtonElement>('[data-fp-part="browse"]')?.focus();
    emit(this, "change", { detail: { files: this.files } });
  };
}

FpFileInput.define();
