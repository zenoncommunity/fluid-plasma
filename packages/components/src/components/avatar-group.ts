/**
 * Registers `<fp-avatar-group>` and exports the corresponding element class.
 *
 * @module
 */

import { FpBase } from "../runtime/fp-base.ts";
import { ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";
import { FpAvatar } from "./avatar.ts";

/** Supported avatar group size values for `fp-avatar-group`. */
export type FpAvatarGroupSize = "s" | "m" | "l";

/**
 * People shown as overlapping avatars. Past `max`, the rest fold into a count.
 *
 * Anatomy from `11.10 Avatar group` in `design/fluid-plasma.figcraft`.
 *
 * @slot - The `fp-avatar`s, most relevant first.
 */
export class FpAvatarGroup extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-avatar-group";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["size", "max", "total", "label"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Diameter of every avatar. @property */
  size: FpAvatarGroupSize = "m";
  /** Avatars shown before the rest fold into a count. @property */
  max: number = 3;
  /** People in all, when not every one has an avatar here. @property */
  total: number = 0;
  /** Accessible name of the group. @property */
  label: string = "People";

  #observer: MutationObserver | null = null;

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#observer = new MutationObserver(() => this.#sync());
    this.#observer.observe(this, { childList: true });
    this.#sync();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#observer?.disconnect();
    this.#observer = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #sync(): void {
    if (!this.isConnected) return;
    setAttr(this, "role", "group");
    setAttr(this, "aria-label", this.label);
    const avatars = [...this.querySelectorAll<FpAvatar>(`:scope > ${FpAvatar.tagName}`)];
    const max = Math.max(1, this.max);
    avatars.forEach((avatar, index) => {
      setAttr(avatar, "size", this.size);
      avatar.toggleAttribute("hidden", index >= max);
    });
    const rest = Math.max(this.total, avatars.length) - Math.min(avatars.length, max);
    if (rest <= 0) {
      removePart(this, "count");
      this.#observer?.takeRecords();
      return;
    }
    const count = ensurePart(this, "span", "count");
    setAttr(count, "role", "img");
    setAttr(count, "aria-label", `${rest} more`);
    setText(count, `+${rest}`);
    if (this.lastElementChild !== count) this.append(count);
    this.#observer?.takeRecords();
  }
}

FpAvatarGroup.define();
