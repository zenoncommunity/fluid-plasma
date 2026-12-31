/**
 * Registers `<fp-chat-message-list>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowDown } from "@znn/fp-icons/icons/arrow-down.ts";
import { iconChatCircle } from "@znn/fp-icons/icons/chat-circle.ts";
import { adoptChildren } from "../runtime/adopt.ts";
import { animateNode, SPRING_EASING } from "../runtime/flow.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { prefersReducedMotion } from "../runtime/motion/motion-env.ts";
import { ensureGlyph, ensurePart, removePart, setAttr, setText } from "../runtime/parts.ts";

FpIcon.provide([iconArrowDown, iconChatCircle]);

const INCOMING_EASING = "cubic-bezier(.3, 1.2, .4, 1)";
const NEAR_BOTTOM = 40;

/**
 * A scrolling conversation. It stays at the newest message while the reader is
 * there. When they have scrolled back, it counts what arrived and offers to
 * jump down.
 *
 * Append `fp-chat-message`s as children. Messages already there make room on a
 * spring and the new one settles into place.
 *
 * Anatomy from `13.03 Chat message list` in `design/fluid-plasma.figcraft`.
 * Motion from `spikes/fluid-button/parts.js`.
 *
 * @slot - Messages and system messages, oldest first.
 */
export class FpChatMessageList extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-chat-message-list";
  /** Reactive properties Elena observes on this element. */
  static override props: string[] = ["label", "loading", "empty"];
  /** Named content slots and the default slot accepted by this element. */
  static slots: string[] = ["default"];

  /** Accessible name of the conversation. @property */
  label: string = "Conversation";
  /** Shows placeholder bubbles. @property */
  loading: boolean = false;
  /** Words shown while there are no messages. @property */
  empty: string = "No messages yet";

  #observer: MutationObserver | null = null;
  #resize: ResizeObserver | null = null;
  #logEl: HTMLElement | null = null;
  #contentEl: HTMLElement | null = null;
  #tops = new Map<Element, number>();
  #seen = new Set<Element>();
  #follow = true;
  #height = 0;
  #scrollTop = 0;
  #clientHeight = 0;
  #clientWidth = 0;
  #unread = 0;
  #from: DOMRect | null = null;
  #motions = new Set<Animation>();

  /** Messages that arrived while the reader was scrolled back. */
  get unread(): number {
    return this.#unread;
  }

  /** Appends a message. Pass the composer's `detail.from` so the words travel from it. */
  add(message: Element, from?: DOMRect): void {
    this.#from = from ?? null;
    this.#content().append(message);
  }

  /** Scrolls to the newest message. */
  jump(): void {
    const log = this.#log();
    this.#follow = true;
    this.#unread = 0;
    log.scrollTo({
      top: log.scrollHeight,
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    });
    this.#chrome();
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener("click", this.#onClick);
    this.#sync();
    this.#observer = new MutationObserver(this.#onMutation);
    this.#observer.observe(this, { childList: true });
    this.#observer.observe(this.#content(), { childList: true });
    this.#log().addEventListener("scroll", this.#onScroll, { passive: true });
    this.#resize = new ResizeObserver(() => {
      const log = this.#log();
      if (
        log.scrollHeight === this.#height &&
        log.clientHeight === this.#clientHeight &&
        log.clientWidth === this.#clientWidth
      ) {
        return;
      }
      if (this.#follow) this.#pin();
      this.#record();
    });
    this.#resize.observe(this.#content());
    this.#resize.observe(this.#log());
    for (const node of this.#messages()) this.#seen.add(node);
    this.#pin();
    this.#record();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener("click", this.#onClick);
    (this.#logEl ?? this.querySelector('[data-fp-part="log"]'))?.removeEventListener(
      "scroll",
      this.#onScroll,
    );
    this.#observer?.disconnect();
    this.#observer = null;
    this.#resize?.disconnect();
    this.#resize = null;
    this.#logEl = null;
    this.#contentEl = null;
    for (const motion of this.#motions) motion.cancel();
    this.#motions.clear();
    this.#tops.clear();
    this.#seen.clear();
    this.#from = null;
    this.#height = 0;
    this.#scrollTop = 0;
    this.#clientHeight = 0;
    this.#clientWidth = 0;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    this.#sync();
  }

  #log(): HTMLElement {
    if (this.#logEl?.parentElement === this) return this.#logEl;
    this.#logEl = ensurePart(this, "div", "log");
    return this.#logEl;
  }

  #content(): HTMLElement {
    const log = this.#log();
    if (this.#contentEl?.parentElement === log) return this.#contentEl;
    this.#contentEl = ensurePart(log, "div", "content");
    return this.#contentEl;
  }

  #messages(): Element[] {
    return [...this.#content().children];
  }

  #sync(): void {
    if (!this.isConnected) return;
    const log = this.#log();
    const content = this.#content();
    adoptChildren(this, () => content);
    log.tabIndex = 0;
    setAttr(content, "role", "log");
    setAttr(content, "aria-label", this.label);
    setAttr(content, "aria-busy", this.loading ? "true" : null);
    content.hidden = this.loading;
    this.#chrome();
    this.#observer?.takeRecords();
  }

  #chrome(): void {
    const count = this.#messages().length;
    if (this.loading) {
      const bones = ensurePart(this, "div", "loading");
      setAttr(bones, "role", "status");
      setAttr(bones, "aria-label", "Loading messages");
      for (const name of ["first", "second", "third"]) ensurePart(bones, "span", name);
    } else {
      removePart(this, "loading");
    }
    if (!this.loading && count === 0) {
      const blank = ensurePart(this, "div", "empty");
      ensureGlyph(blank, "glyph", "chat-circle");
      setText(ensurePart(blank, "span", "words"), this.empty);
    } else {
      removePart(this, "empty");
    }
    if (this.#unread > 0) {
      let button = this.querySelector<HTMLButtonElement>(':scope > [data-fp-part="jump"]');
      if (!button) {
        button = ensurePart(this, "button", "jump");
        button.type = "button";
        ensureGlyph(button, "glyph", "arrow-down");
      }
      setText(
        ensurePart(button, "span", "words"),
        `${this.#unread} new ${this.#unread === 1 ? "message" : "messages"}`,
      );
    } else {
      removePart(this, "jump");
    }
    this.#observer?.takeRecords();
  }

  #pin(): void {
    const log = this.#log();
    log.scrollTop = log.scrollHeight;
  }

  #record(): void {
    const log = this.#log();
    this.#height = log.scrollHeight;
    this.#scrollTop = log.scrollTop;
    this.#clientHeight = log.clientHeight;
    this.#clientWidth = log.clientWidth;
    const origin = log.getBoundingClientRect().top;
    const tops = new Map<Element, number>();
    for (const node of this.#content().children) {
      tops.set(node, node.getBoundingClientRect().top - origin + this.#scrollTop);
    }
    this.#tops = tops;
  }

  #play(node: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void {
    const motion = animateNode(node, frames, options);
    if (!motion) return;
    this.#motions.add(motion);
    motion.onfinish = motion.oncancel = () => this.#motions.delete(motion);
  }

  #onMutation = (): void => {
    const content = this.#content();
    adoptChildren(this, () => content);
    const messages = this.#messages();
    const known = messages.findLastIndex((node) => this.#seen.has(node));
    const incoming = messages.slice(known + 1).filter((node) => !this.#seen.has(node));
    this.#seen = new Set(messages);
    const log = this.#log();
    const prevScrollTop = log.scrollTop;
    const near = this.#height - prevScrollTop - log.clientHeight < NEAR_BOTTOM;
    this.#follow = near || incoming.some((node) => node.getAttribute("from") === "me");
    if (this.#follow) {
      this.#unread = 0;
    } else {
      this.#unread += incoming.filter((node) => node.localName === "fp-chat-message").length;
    }
    this.#chrome();
    if (this.#follow) this.#pin();

    this.#height = log.scrollHeight;
    this.#scrollTop = log.scrollTop;
    this.#clientHeight = log.clientHeight;
    this.#clientWidth = log.clientWidth;

    if (prefersReducedMotion()) {
      this.#from = null;
      this.#tops.clear();
      return;
    }

    const logRect = log.getBoundingClientRect();
    const origin = logRect.top;
    const viewHeight = logRect.height;
    const nextTops = new Map<Element, number>();
    const shifts: [Element, number][] = [];

    for (const node of messages) {
      const rect = node.getBoundingClientRect();
      const nowY = rect.top - origin;
      nextTops.set(node, nowY + this.#scrollTop);
      const wasContentY = this.#tops.get(node);
      if (wasContentY === undefined) continue;
      const wasY = wasContentY - prevScrollTop;
      const dy = wasY - nowY;
      if (!dy) continue;
      const bottomY = rect.bottom - origin;
      if ((bottomY >= 0 && nowY <= viewHeight) || (bottomY + dy >= 0 && wasY <= viewHeight)) {
        shifts.push([node, dy]);
      }
    }

    const arrivals: {
      bubble: Element;
      mine: boolean;
      to: DOMRect;
      from: DOMRect | null;
      index: number;
    }[] = [];
    if (this.#follow && !this.loading) {
      incoming.forEach((node, index) => {
        const bubble =
          node.querySelector<HTMLElement>(':scope > * > [data-fp-part="bubble"]') ?? node;
        const mine = (node.getAttribute("from") ?? "me") === "me";
        arrivals.push({
          bubble,
          mine,
          to: bubble.getBoundingClientRect(),
          from: mine ? this.#from : null,
          index,
        });
      });
    }

    this.#tops = nextTops;
    this.#from = null;

    for (const [node, dy] of shifts) {
      this.#play(node, [{ transform: `translateY(${dy}px)` }, { transform: "none" }], {
        duration: 420,
        easing: SPRING_EASING,
      });
    }
    for (const { bubble, mine, to, from, index } of arrivals) {
      if (bubble instanceof HTMLElement) {
        bubble.style.transformOrigin = from ? "" : mine ? "100% 100%" : "0 100%";
      }
      this.#play(
        bubble,
        [
          from
            ? {
                transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(.92)`,
                opacity: 0.4,
                borderRadius: "26px",
              }
            : { transform: "scale(.6)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 480, easing: INCOMING_EASING, delay: index * 160, fill: "backwards" },
      );
    }
  };

  #onScroll = (): void => {
    const log = this.#log();
    this.#scrollTop = log.scrollTop;
    this.#follow = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM;
    if (this.#follow && this.#unread) {
      this.#unread = 0;
      this.#chrome();
    }
  };

  #onClick = (event: Event): void => {
    if ((event.target as Element).closest('[data-fp-part="jump"]')) {
      this.jump();
      this.#log().focus({ preventScroll: true });
    }
  };
}

FpChatMessageList.define();
