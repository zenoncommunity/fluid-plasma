/**
 * Registers `<fp-tree-item>` and `<fp-tree-list>` and exports the corresponding element classes.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconCaretDown } from "@znn/fp-icons/icons/caret-down.ts";
import { iconCaretRight } from "@znn/fp-icons/icons/caret-right.ts";
import { iconFile } from "@znn/fp-icons/icons/file.ts";
import { iconFolder } from "@znn/fp-icons/icons/folder.ts";
import { emit } from "../runtime/events.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { setAttr } from "../runtime/parts.ts";

FpIcon.provide([iconCaretDown, iconCaretRight, iconFile, iconFolder]);

const TREE_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", " "];
const TREE_BONES = 3;

function ensureIcon(parent: Element, part: string, name: string): void {
  let icon = parent.querySelector(`:scope > fp-icon[data-fp-part="${part}"]`);
  if (!icon) {
    icon = document.createElement("fp-icon");
    icon.setAttribute("data-fp-part", part);
    icon.setAttribute("name", name);
    parent.append(icon);
  }
  if (icon.getAttribute("name") !== name) icon.setAttribute("name", name);
}

/**
 * One node of an `fp-tree-list`. Nest `fp-tree-item` elements inside it to make
 * it a branch. Carets and row icons are `<fp-icon>` elements.
 *
 * Anatomy from `06.13 Tree list` in `design/fluid-plasma.figcraft`.
 *
 * @slot - Child tree items.
 */
export class FpTreeItem extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tree-item";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = [
    "label",
    "icon",
    "value",
    "expanded",
    "expandable",
    "selected",
    "disabled",
    "loading",
  ];

  /** Text of the row. @property */
  label: string = "";
  /** Name of an fp-icon. Defaults to a folder on branches and a file on leaves. @property */
  icon: string = "";
  /** Value reported in events. Falls back to the label. @property */
  value: string = "";
  /** Shows the child items. @property */
  expanded: boolean = false;
  /** Marks a branch whose children arrive later. @property */
  expandable: boolean = false;
  /** Whether the item is the selected one. @property */
  selected: boolean = false;
  /** Prevents selection and toggling. @property */
  disabled: boolean = false;
  /** Shows placeholders while the children load. @property */
  loading: boolean = false;

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.refresh();
  }

  /** Initializes DOM references and behavior after the first render. */
  override firstUpdated(): void {
    if (!this.label) this.warnMissingAccessibleName();
  }

  /** Whether the item can open. */
  get branch(): boolean {
    return (
      this.expandable ||
      this.loading ||
      this.querySelector(
        ':scope > fp-tree-item, :scope > [data-fp-part="group"] > fp-tree-item',
      ) !== null
    );
  }

  /** Rebuilds the row and the group from the current props and children. */
  refresh(): void {
    if (!this.isConnected) return;
    let depth = 0;
    for (let node = this.parentElement; node && node.localName !== "fp-tree-list";) {
      if (node.localName === "fp-tree-item") depth++;
      node = node.parentElement;
    }
    setAttr(this, "role", "treeitem");
    setAttr(this, "aria-level", String(depth + 1));
    setAttr(this, "aria-label", this.label);
    setAttr(this, "aria-selected", String(this.selected));
    setAttr(this, "aria-disabled", this.disabled ? "true" : null);
    setAttr(this, "aria-busy", this.loading ? "true" : null);

    const branch = this.branch;
    setAttr(this, "aria-expanded", branch ? String(this.expanded) : null);

    this.#row(depth, branch);
    this.#group(depth, branch);
  }

  #row(depth: number, branch: boolean): void {
    let row = this.querySelector<HTMLElement>(':scope > [data-fp-part="row"]');
    if (!row) {
      row = document.createElement("div");
      row.setAttribute("data-fp-part", "row");
      this.prepend(row);
    }
    const shape = `${depth}:${branch}`;
    if (row.dataset.shape !== shape) {
      row.dataset.shape = shape;
      row.replaceChildren();
      for (let level = 0; level < depth; level++) {
        const guide = document.createElement("span");
        guide.setAttribute("data-fp-part", "guide");
        row.append(guide);
      }
      if (branch) {
        ensureIcon(row, "caret", "caret-right");
      } else {
        const spacer = document.createElement("span");
        spacer.setAttribute("data-fp-part", "spacer");
        row.append(spacer);
      }
      ensureIcon(row, "glyph", "file");
      const text = document.createElement("span");
      text.setAttribute("data-fp-part", "label");
      row.append(text);
    }
    if (branch) ensureIcon(row, "caret", this.expanded ? "caret-down" : "caret-right");
    ensureIcon(row, "glyph", this.icon || (branch ? "folder" : "file"));
    const text = row.querySelector(':scope > [data-fp-part="label"]');
    if (text && text.textContent !== this.label) text.textContent = this.label;
  }

  #group(depth: number, branch: boolean): void {
    let group = this.querySelector<HTMLElement>(':scope > [data-fp-part="group"]');
    const children = this.querySelectorAll(":scope > fp-tree-item");
    if (!branch) {
      group?.remove();
      return;
    }
    if (!group) {
      group = document.createElement("div");
      group.setAttribute("data-fp-part", "group");
      group.setAttribute("role", "group");
      this.append(group);
    }
    for (const child of children) group.append(child);
    group.hidden = !this.expanded;

    let bones = group.querySelector<HTMLElement>(':scope > [data-fp-part="bones"]');
    if (!this.loading) {
      bones?.remove();
      return;
    }
    if (!bones) {
      bones = document.createElement("div");
      bones.setAttribute("data-fp-part", "bones");
      bones.setAttribute("aria-hidden", "true");
      for (let index = 0; index < TREE_BONES; index++) bones.append(document.createElement("span"));
      group.append(bones);
    }
    bones.style.setProperty("--_depth", String(depth + 1));
  }
}

FpTreeItem.define();

/**
 * A nested list on an ink panel. One row takes Tab. Arrow keys, Home and End
 * move between rows and open or close branches, Enter and Space select.
 *
 * Anatomy from `06.13 Tree list` in `design/fluid-plasma.figcraft`.
 *
 * @event tree-select - Fired when a row is selected. `detail.value` holds its value.
 * @event tree-toggle - Fired when a branch opens or closes. `detail.value` and `detail.expanded`.
 * @slot - The top level `fp-tree-item` elements.
 */
export class FpTreeList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-tree-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label"];

  /** Accessible name of the tree. @property */
  label: string = "Tree";

  #observer: MutationObserver | null = null;
  #active: FpTreeItem | null = null;
  #ownsName = false;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.addEventListener("keydown", this.#onKeyDown);
    this.addEventListener("focusin", this.#onFocusIn);
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, {
      childList: true,
      subtree: true,
      attributeFilter: ["expanded", "expandable", "selected", "disabled", "loading", "label"],
    });
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    this.removeEventListener("keydown", this.#onKeyDown);
    this.removeEventListener("focusin", this.#onFocusIn);
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
    queueMicrotask(() => this.#sync());
  }

  #items(): FpTreeItem[] {
    return [...this.querySelectorAll<FpTreeItem>("fp-tree-item")];
  }

  #parent(item: Element): FpTreeItem | null {
    const parent = item.parentElement?.closest<FpTreeItem>("fp-tree-item") ?? null;
    return parent && this.contains(parent) ? parent : null;
  }

  #visible(): FpTreeItem[] {
    return this.#items().filter((item) => {
      for (let node = this.#parent(item); node; node = this.#parent(node)) {
        if (!node.hasAttribute("expanded")) return false;
      }
      return true;
    });
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "tree");
    if (!this.hasAttribute("aria-label") && !this.hasAttribute("aria-labelledby")) {
      this.#ownsName = true;
    }
    if (this.#ownsName) setAttr(this, "aria-label", this.label);

    const items = this.#items();
    for (const item of items) item.refresh?.();
    this.#syncTabindex(items);
    this.#observer?.takeRecords();
  }

  #syncTabindex(items = this.#items()): void {
    const visible = items.filter((item) => {
      for (let node = this.#parent(item); node; node = this.#parent(node)) {
        if (!node.hasAttribute("expanded")) return false;
      }
      return true;
    });
    const tabbable =
      visible.find((item) => item === this.#active) ??
      visible.find((item) => item.hasAttribute("selected")) ??
      visible[0];
    for (const item of items) {
      setAttr(item, "tabindex", item === tabbable ? "0" : "-1");
    }
  }

  #focus(item: FpTreeItem): void {
    this.#active = item;
    this.#syncTabindex();
    item.focus();
  }

  #toggle(item: FpTreeItem, expanded = !item.expanded): void {
    if (!item.branch || item.disabled || item.expanded === expanded) return;
    item.expanded = expanded;
    item.refresh();
    this.#syncTabindex();
    this.#observer?.takeRecords();
    emit(item, "tree-toggle", { detail: { value: item.value || item.label, expanded } });
  }

  #select(item: FpTreeItem): void {
    if (item.disabled) return;
    const items = this.#items();
    for (const other of items) {
      const next = other === item;
      if (other.selected !== next) {
        other.selected = next;
        other.refresh();
      }
    }
    this.#syncTabindex(items);
    this.#observer?.takeRecords();
    emit(item, "tree-select", { detail: { value: item.value || item.label } });
  }

  #onClick = (event: Event): void => {
    const target = event.target as Element;
    const row = target.closest('[data-fp-part="row"]');
    const item = row?.parentElement as FpTreeItem | null | undefined;
    if (!item || !this.contains(item)) return;
    this.#focus(item);
    if (target.closest('[data-fp-part="caret"]')) {
      this.#toggle(item);
      return;
    }
    this.#select(item);
    this.#toggle(item);
  };

  #onFocusIn = (event: Event): void => {
    const item = (event.target as Element).closest<FpTreeItem>("fp-tree-item");
    if (!item || item === this.#active) return;
    this.#active = item;
    this.#syncTabindex();
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    const item = event.target as FpTreeItem;
    if (item.localName !== "fp-tree-item" || !TREE_KEYS.includes(event.key)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const visible = this.#visible();
    const index = visible.indexOf(item);
    let next: FpTreeItem | null | undefined;

    if (event.key === "ArrowDown") next = visible[index + 1];
    else if (event.key === "ArrowUp") next = visible[index - 1];
    else if (event.key === "Home") next = visible[0];
    else if (event.key === "End") next = visible[visible.length - 1];
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const rtl = getComputedStyle(this).direction === "rtl";
      const open = rtl ? "ArrowLeft" : "ArrowRight";
      if (event.key === open) {
        if (item.branch && !item.expanded) this.#toggle(item, true);
        else if (item.branch) next = visible.find((other) => this.#parent(other) === item);
      } else if (item.branch && item.expanded && !item.disabled) {
        this.#toggle(item, false);
      } else {
        next = this.#parent(item);
      }
    } else {
      this.#select(item);
      if (event.key === "Enter") this.#toggle(item);
    }
    if (next) this.#focus(next);
  };
}

FpTreeList.define();
