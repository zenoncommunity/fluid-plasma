import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import "@znn/fp-icons";

import { mount, moving, still, until } from "./overlay-helpers.ts";
import { tick } from "./styles.ts";

import { FpChatComposer } from "../src/components/chat-composer.ts";
import { FpChatMessageList } from "../src/components/chat-message-list.ts";
import { FpChatMessage } from "../src/components/chat-message.ts";
import { FpChatSystemMessage } from "../src/components/chat-system-message.ts";
import { FpChatToolCalls } from "../src/components/chat-tool-calls.ts";
import { FpCommentPin } from "../src/components/comment-pin.ts";

FpChatComposer.define();
FpChatMessage.define();
FpChatMessageList.define();
FpChatSystemMessage.define();
FpChatToolCalls.define();
FpCommentPin.define();

const part = <T extends Element = HTMLElement>(el: Element, name: string): T =>
  el.querySelector<T>(`[data-fp-part="${name}"]`)!;

const field = (el: Element) => el.querySelector("textarea")!;
const sendButton = (el: Element) => part<HTMLButtonElement>(el, "send");

function words(count: number): string {
  return Array.from(
    { length: count },
    (_, i) => `<fp-chat-message from="assistant">Line ${i}</fp-chat-message>`,
  ).join("");
}

beforeEach(still);
afterEach(async () => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  await moving();
});

test("composer arms send only for trimmed text and sends on Enter", async () => {
  const el = await mount<FpChatComposer>(`<fp-chat-composer></fp-chat-composer>`);
  expect(getComputedStyle(sendButton(el)).visibility).toBe("visible");
  expect(sendButton(el).disabled).toBe(true);
  const sent = vi.fn();
  el.addEventListener("send", (event) => sent((event as CustomEvent).detail.message));
  field(el).focus();
  await userEvent.keyboard("   ");
  expect(sendButton(el).disabled).toBe(true);
  await userEvent.keyboard("[Enter]");
  expect(sent).not.toHaveBeenCalled();
  await userEvent.keyboard("hi");
  expect(getComputedStyle(sendButton(el)).visibility).toBe("visible");
  await userEvent.keyboard("{Shift>}[Enter]{/Shift}there");
  expect(sent).not.toHaveBeenCalled();
  field(el).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }),
  );
  expect(sent).not.toHaveBeenCalled();
  await userEvent.keyboard("[Enter]");
  expect(sent).toHaveBeenCalledWith("hi\nthere");
  expect(field(el).value).toBe("");
  expect(el.value).toBe("");
  expect(sendButton(el).disabled).toBe(true);
  expect(part(el, "live").textContent).toBe("Message sent");
});

test("composer keeps a refused draft and grows between 24 and 120px", async () => {
  const el = await mount<FpChatComposer>(`<fp-chat-composer></fp-chat-composer>`);
  expect(field(el).style.height).toBe("24px");
  el.value = "one\ntwo\nthree";
  await tick();
  expect(field(el).style.height).toBe("72px");
  el.value = Array(12).fill("line").join("\n");
  await tick();
  expect(field(el).style.height).toBe("120px");
  expect(field(el).style.overflowY).toBe("auto");
  el.addEventListener("send", (event) => event.preventDefault());
  sendButton(el).click();
  expect(el.value).not.toBe("");
});

test("the send button waits in place and a drop leaves it on send", async () => {
  await moving();
  const el = await mount<FpChatComposer>(`<fp-chat-composer></fp-chat-composer>`);
  expect(sendButton(el).getClientRects()).toHaveLength(1);
  expect(sendButton(el).disabled).toBe(true);
  field(el).focus();
  await userEvent.keyboard("h");
  expect(sendButton(el).disabled).toBe(false);
  await userEvent.keyboard("[Enter]");
  expect(sendButton(el).disabled).toBe(true);
  expect(el.querySelector('[data-fp-part="drop"]')).not.toBeNull();
  await until(() => !el.querySelector('[data-fp-part="drop"]'));

  await still();
  await userEvent.keyboard("x[Enter]");
  expect(el.querySelector('[data-fp-part="drop"]')).toBeNull();
  el.remove();
});

test("composer covers files, dictation, sending, disabled and error", async () => {
  const el = await mount<FpChatComposer>(
    `<fp-chat-composer attachments="wallet.json,logs.txt" value="Why?"></fp-chat-composer>`,
  );
  const events: string[] = [];
  for (const name of ["attach", "dictate", "stop", "attachment-remove"]) {
    el.addEventListener(name, () => events.push(name));
  }
  el.querySelector<HTMLButtonElement>('[aria-label="Remove wallet.json"]')!.click();
  expect(el.files).toEqual(["logs.txt"]);
  part<HTMLButtonElement>(el, "attach").click();
  part<HTMLButtonElement>(el, "dictate").click();
  expect(el.listening).toBe(true);
  expect(field(el).hidden).toBe(true);
  expect(part(el, "listening").textContent).toContain("Listening");
  expect(part(el, "dictate").getAttribute("aria-label")).toBe("Stop dictation");
  expect(getComputedStyle(part(el, "wave").firstElementChild!).animationName).toBe("none");
  part<HTMLButtonElement>(el, "dictate").click();
  el.sending = true;
  await tick();
  expect(getComputedStyle(sendButton(el)).visibility).toBe("hidden");
  part<HTMLButtonElement>(el, "stop").click();
  expect(events).toEqual(["attachment-remove", "attach", "dictate", "dictate", "stop"]);
  el.sending = false;
  el.error = "Not sent. Try again.";
  await tick();
  expect(field(el).getAttribute("aria-invalid")).toBe("true");
  expect(part(el, "error").getAttribute("role")).toBe("alert");
  el.disabled = true;
  await tick();
  expect(field(el).disabled).toBe(true);
  expect(sendButton(el).disabled).toBe(true);
  expect(part<HTMLButtonElement>(el, "attach").disabled).toBe(true);
});

test("composer shows what the draft names as chips and empties them on send", async () => {
  const el = await mount<FpChatComposer>(
    `<fp-chat-composer value="Rewards from Flux" references='[{"chip":"pillar","text":"Flux"}]'></fp-chat-composer>`,
  );
  const list = part(el, "references");
  expect(list.getAttribute("aria-label")).toBe("In this message");
  expect(list.querySelector("fp-badge")!.getAttribute("chip")).toBe("pillar");
  expect(list.textContent).toBe("Flux");
  el.references = [
    { chip: "address", text: "z1qzal…4dkp" },
    { chip: "momentum", text: "9,012,455" },
  ];
  await tick();
  expect(part(el, "references").querySelectorAll("fp-badge")).toHaveLength(2);
  el.send();
  await tick();
  expect(el.references).toEqual([]);
  expect(el.querySelector('[data-fp-part="references"]')).toBeNull();
});

test("composer send carries a snapshot of the references", async () => {
  const el = await mount<FpChatComposer>(
    `<fp-chat-composer value="Rewards from Flux" references='[{"chip":"pillar","text":"Flux"}]'></fp-chat-composer>`,
  );
  const given = el.references;
  const sent: FpChatComposer["references"][] = [];
  const read = (event: Event) => sent.push((event as CustomEvent).detail.references);
  el.addEventListener("send", (event) => event.preventDefault(), { once: true });
  el.addEventListener("send", read);
  el.send();
  expect(el.references).toBe(given);
  el.send();
  expect(el.references).toEqual([]);
  for (const references of sent) {
    expect(references).toEqual([{ chip: "pillar", text: "Flux" }]);
    expect(references).not.toBe(given);
    expect(references[0]).not.toBe(given[0]);
  }
  expect(sent).toHaveLength(2);
});

test("composer keeps its reference chips through unrelated updates", async () => {
  const el = await mount<FpChatComposer>(
    `<fp-chat-composer references='[{"chip":"pillar","text":"Flux"},{"chip":"momentum","text":"9"}]'></fp-chat-composer>`,
  );
  const badges = () => [...el.querySelectorAll('[data-fp-part="references"] fp-badge')];
  const before = badges();
  const changes: MutationRecord[] = [];
  const watch = new MutationObserver((records) => changes.push(...records));
  watch.observe(part(el, "references"), {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  el.placeholder = "Ask";
  await tick();
  el.value = "typing";
  await tick();
  el.disabled = true;
  await tick();
  el.references = el.references.map((reference) => ({ ...reference }));
  await tick();
  expect(changes).toHaveLength(0);
  watch.disconnect();
  el.references = [{ chip: "address", text: "z1qzal…4dkp" }];
  await tick();
  expect(badges()).toEqual([before[0]]);
  expect(badges()[0]!.getAttribute("chip")).toBe("address");
  expect(badges()[0]!.textContent).toBe("z1qzal…4dkp");
});

test("message shows each sender and state, and copies and retries", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  const el = await mount<FpChatMessage>(
    `<fp-chat-message from="person" author="Alex Kim" time="14:30">The node is back up.</fp-chat-message>`,
  );
  expect(el.getAttribute("aria-label")).toBe("Message from Alex Kim");
  expect(el.querySelector("fp-avatar")!.getAttribute("label")).toBe("Alex Kim");
  expect(el.message).toBe("The node is back up.");
  expect(part(el, "time").textContent).toBe("14:30");
  part<HTMLButtonElement>(el, "copy").click();
  await until(() => part(el, "copy").getAttribute("aria-label") === "Copied");
  expect(write).toHaveBeenCalledWith("The node is back up.");

  el.status = "streaming";
  await tick();
  expect(part(el, "progress").textContent).toBe("Writing");
  expect(part(el, "caret")).not.toBeNull();
  expect(part(el, "copy")).toBeNull();
  el.status = "sending";
  await tick();
  expect(part(el, "progress").textContent).toBe("Sending");
  expect(part(el, "caret")).toBeNull();
  el.status = "failed";
  el.from = "me";
  await tick();
  const retry = vi.fn();
  el.addEventListener("retry", retry);
  part<HTMLButtonElement>(el, "retry").focus();
  await userEvent.keyboard("[Enter]");
  expect(retry).toHaveBeenCalledOnce();
  expect(el.querySelector("fp-avatar")).toBeNull();
  expect(el.getAttribute("aria-label")).toBe("Message from You");
  el.remove();
});

test("message list shows empty, loading and appended messages at the bottom", async () => {
  const el = await mount<FpChatMessageList>(
    `<fp-chat-message-list empty="Ask about your wallet"></fp-chat-message-list>`,
  );
  expect(part(el, "empty").textContent).toBe("Ask about your wallet");
  expect(part(el, "content").getAttribute("role")).toBe("log");
  el.loading = true;
  await tick();
  expect(part(el, "loading").getAttribute("role")).toBe("status");
  expect(part(el, "empty")).toBeNull();
  el.loading = false;
  await tick();
  el.insertAdjacentHTML("beforeend", words(20));
  await tick();
  const log = part(el, "log");
  expect(part(el, "content").children).toHaveLength(20);
  expect(part(el, "empty")).toBeNull();
  expect(log.scrollHeight - log.scrollTop - log.clientHeight).toBeLessThan(2);
  expect(part(el, "jump")).toBeNull();
});

test("message list counts what arrives while scrolled back and jumps down", async () => {
  const el = await mount<FpChatMessageList>(
    `<fp-chat-message-list>${words(20)}</fp-chat-message-list>`,
  );
  const log = part(el, "log");
  log.scrollTop = 0;
  await tick();
  el.insertAdjacentHTML("beforeend", words(2));
  await tick();
  expect(log.scrollTop).toBe(0);
  expect(el.unread).toBe(2);
  expect(part(el, "jump").textContent).toBe("2 new messages");
  part<HTMLButtonElement>(el, "jump").click();
  await tick();
  expect(el.unread).toBe(0);
  expect(part(el, "jump")).toBeNull();
  expect(log.scrollHeight - log.scrollTop - log.clientHeight).toBeLessThan(2);
});

test("message list moves with the spike FLIP timings and stands still on request", async () => {
  await moving();
  const el = await mount<FpChatMessageList>(
    `<fp-chat-message-list>${words(3)}</fp-chat-message-list>`,
  );
  const animate = vi.spyOn(Element.prototype, "animate");
  const message = document.createElement("fp-chat-message");
  message.textContent = "Send 5 ZNN.";
  el.add(message, new DOMRect(0, 500, 200, 24));
  await tick();
  const timings = animate.mock.calls.map((call) => call[1] as KeyframeAnimationOptions);
  expect(timings.filter((t) => t.duration === 420)).toHaveLength(3);
  expect(timings.filter((t) => t.duration === 420)[0]!.easing).toBe(
    "cubic-bezier(.3, 1.45, .5, 1)",
  );
  const incoming = timings.filter((t) => t.duration === 480);
  expect(incoming).toHaveLength(1);
  expect(incoming[0]!.easing).toBe("cubic-bezier(.3, 1.2, .4, 1)");

  animate.mockClear();
  await still();
  el.insertAdjacentHTML("beforeend", words(1));
  await tick();
  expect(animate).not.toHaveBeenCalled();
  el.remove();
  expect(el.getAnimations({ subtree: true })).toHaveLength(0);
});

test("system message is a note, a named separator or a warning", async () => {
  const el = await mount<FpChatSystemMessage>(
    `<fp-chat-system-message>Carol joined the chat</fp-chat-system-message>`,
  );
  expect(el.getAttribute("role")).toBe("note");
  el.type = "divider";
  await tick();
  expect(el.getAttribute("role")).toBe("separator");
  expect(el.getAttribute("aria-label")).toBe("Carol joined the chat");
  el.type = "warning";
  await tick();
  expect(part(el, "glyph").getAttribute("label")).toBe("Warning");
  expect(el.hasAttribute("aria-label")).toBe(false);
});

test("tool call opens its detail and shows progress with a spinner", async () => {
  const el = await mount<FpChatToolCalls>(
    `<fp-chat-tool-calls heading="Read your balance"><code>ledger.getAccountInfoByAddress</code></fp-chat-tool-calls>`,
  );
  const head = part<HTMLButtonElement>(el, "head");
  const toggled = vi.fn();
  el.addEventListener("toggle", (event) => toggled((event as unknown as CustomEvent).detail.open));
  expect(head.getAttribute("aria-expanded")).toBe("false");
  expect(part(el, "region").hasAttribute("inert")).toBe(true);
  head.focus();
  await userEvent.keyboard("[Enter]");
  expect(toggled).toHaveBeenCalledWith(true);
  expect(head.getAttribute("aria-expanded")).toBe("true");
  expect(part(el, "region").hasAttribute("inert")).toBe(false);
  expect(getComputedStyle(part(el, "region")).transitionDuration).toBe("0s");
  el.status = "running";
  await tick();
  expect(part(el, "lead").querySelector("fp-spinner")!.getAttribute("variant")).toBe("droplet");
  el.status = "failed";
  await tick();
  expect(part(el, "lead").querySelector("fp-spinner")).toBeNull();
  expect(part(el, "lead").querySelector("fp-icon")!.getAttribute("name")).toBe("x-circle");
});

test("comment pin names its state, opens its thread and takes a reply", async () => {
  const el = await mount<FpCommentPin>(
    `<fp-comment-pin count="2" author="Carol" unread><p>Check this address.</p></fp-comment-pin>`,
  );
  const pin = part<HTMLButtonElement>(el, "pin");
  expect(pin.getAttribute("aria-label")).toBe("2 comments, from Carol, unread");
  expect(pin.textContent).toBe("2");
  pin.focus();
  await userEvent.keyboard("[Enter]");
  expect(el.open).toBe(true);
  expect(part(el, "panel").textContent).toContain("Check this address.");
  const reply = part<HTMLInputElement>(el, "reply");
  await until(() => document.activeElement === reply);
  const replies = vi.fn();
  el.addEventListener("reply", (event) => replies((event as CustomEvent).detail.value));
  await userEvent.keyboard("Done[Enter]");
  expect(replies).toHaveBeenCalledWith("Done");
  expect(reply.value).toBe("");
  await userEvent.keyboard("[Escape]");
  expect(el.open).toBe(false);
  expect(document.activeElement).toBe(pin);

  el.resolved = true;
  await tick();
  expect(part(pin, "glyph").getAttribute("name")).toBe("check");
  el.resolved = false;
  el.count = 0;
  await tick();
  expect(pin.getAttribute("aria-label")).toBe("Add comment");
  expect(part(pin, "glyph").getAttribute("name")).toBe("plus");
});
