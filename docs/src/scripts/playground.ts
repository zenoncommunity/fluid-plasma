type Control = HTMLElement & { value?: string; checked?: boolean };
type Kind = "switch" | "choice" | "input";
type Target = HTMLElement & { text?: string };

const NONE = "__none__";
const PRIVATE_ATTRIBUTES = /^data-/;

function readControl(control: Control, kind: Kind): string | null {
  if (kind === "switch") return control.querySelector("input")?.checked ? "" : null;
  if (kind === "choice") {
    const value = control.getAttribute("value") || control.value || NONE;
    return value === NONE ? null : value;
  }
  return control.querySelector("input")?.value || null;
}

function readAttribute(target: Target, name: string): string | null {
  return target.getAttribute(name) ?? (name === "text" ? target.text || null : null);
}

function isStructured(value: string | null | undefined): boolean {
  if (!value || !/^[[{]/.test(value)) return false;
  try {
    return typeof JSON.parse(value) === "object";
  } catch {
    return false;
  }
}

function writeAttribute(
  target: Target,
  name: string,
  value: string | null,
  fallback: string,
): void {
  if (name === "text") {
    target.removeAttribute("text");
    target.text = value ?? "";
  } else if (value === null && (!fallback || fallback === "false" || fallback === "true")) {
    target.removeAttribute(name);
  } else target.setAttribute(name, value ?? fallback);
}

function writeControl(control: Control, kind: Kind, value: string | null): void {
  const native = control.querySelector("input");
  if (kind === "switch") {
    const checked = value !== null;
    control.checked = checked;
    if (native) native.checked = checked;
    return;
  }
  if (kind === "choice") {
    const fallback = control.dataset.apiDefault || ("apiNullable" in control.dataset ? NONE : "");
    const next = value ?? fallback;
    if (control.getAttribute("value") !== next) control.setAttribute("value", next);
    return;
  }
  const next = value ?? "";
  if (native?.value === next) return;
  control.value = next;
  if (native) native.value = next;
}

function mount(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>("[data-playground-stage]");
  const template = root.querySelector<HTMLTemplateElement>("template[data-playground-source]");
  const controls = [...root.querySelectorAll<Control>("[data-api-control]")];
  const live = stage?.firstElementChild;
  if (!stage || !template || !live) return;

  const documented = new Map<string, Map<string, string>>();
  for (const control of controls) {
    const { apiTag = "", apiControl = "", apiDefault = "" } = control.dataset;
    const attributes = documented.get(apiTag) ?? new Map<string, string>();
    documented.set(apiTag, attributes.set(apiControl, apiDefault));
  }

  const collect = (scope: Element | DocumentFragment) => [
    ...scope.querySelectorAll<HTMLElement>("[data-playground-key]"),
  ];
  const elements = collect(stage);
  const pristine = collect(template.content);
  const texts = elements.map((element: Target) => element.text);
  const namesOf = (element: Element) => [...(documented.get(element.localName)?.keys() ?? [])];
  const targetOf = (tag: string) =>
    elements.find((element) => element.localName === tag && "playgroundTarget" in element.dataset);

  let held: Control | null = null;

  const syncControls = () => {
    for (const control of controls) {
      if (control === held) continue;
      const target = targetOf(control.dataset.apiTag ?? "");
      const name = control.dataset.apiControl ?? "";
      if (target)
        writeControl(control, control.dataset.apiKind as Kind, readAttribute(target, name));
    }
  };

  const markup = () => {
    const copy = template.content.cloneNode(true) as DocumentFragment;
    collect(copy).forEach((element, index) => {
      const source = elements[index];
      if (!source?.isConnected) {
        const gap = element.previousSibling;
        if (gap?.nodeType === Node.TEXT_NODE) gap.remove();
        element.remove();
        return;
      }
      for (const [name, fallback] of documented.get(element.localName) ?? []) {
        if (name === "text") {
          const text = (source as Target).text;
          if (text !== texts[index] && element.childElementCount === 0) {
            element.textContent = text ?? "";
          }
          continue;
        }
        const value = source.getAttribute(name);
        if (value === null || (value !== "" && value === fallback)) element.removeAttribute(name);
        else element.setAttribute(name, value);
      }
    });
    for (const element of copy.querySelectorAll("*")) {
      for (const { name } of [...element.attributes]) {
        if (PRIVATE_ATTRIBUTES.test(name)) element.removeAttribute(name);
      }
    }
    const holder = document.createElement("div");
    holder.append(copy);
    return holder.innerHTML.trim().replace(/ ([\w-]+)=""/g, " $1");
  };

  const status = root.querySelector<HTMLElement>("[data-playground-status]");
  const restingStatus = status?.textContent ?? "";
  for (const name of (root.dataset.playgroundEvents ?? "").split(" ").filter(Boolean)) {
    stage.addEventListener(name, (event) => {
      if (!status) return;
      const detail = (event as CustomEvent<unknown>).detail;
      status.textContent = detail ? `${name} ${JSON.stringify(detail)}` : name;
    });
  }

  for (const control of controls) {
    const kind = control.dataset.apiKind as Kind;
    const { apiTag = "", apiControl = "" } = control.dataset;
    control.addEventListener(kind === "input" ? "input" : "change", (event) => {
      const chosen = (event as CustomEvent<{ value?: string } | null>).detail?.value;
      if (kind === "choice" && chosen !== undefined) control.setAttribute("value", chosen);
      const target = targetOf(apiTag);
      if (!target) return;
      const value = readControl(control, kind);
      const authored = pristine[elements.indexOf(target)]?.getAttribute(apiControl);
      const structured = isStructured(authored) || isStructured(control.dataset.apiDefault);
      if (value !== null && structured && !isStructured(value)) return;
      writeAttribute(target, apiControl, value, control.dataset.apiDefault ?? "");
      root.dispatchEvent(
        new CustomEvent("playground-change", { detail: { target, name: apiControl, value } }),
      );
    });
  }

  const ac = new AbortController();
  const { signal } = ac;
  const release = () => {
    window.setTimeout(() => {
      if (!root.isConnected) return;
      held = null;
      syncControls();
    });
  };
  window.addEventListener(
    "pointerdown",
    (event) => {
      held = controls.find((control) => event.composedPath().includes(control)) ?? null;
      if (held?.dataset.apiKind !== "switch") held = null;
    },
    { capture: true, signal },
  );
  window.addEventListener("pointerup", release, { capture: true, signal });
  window.addEventListener("pointercancel", release, { capture: true, signal });

  const observer = new MutationObserver(syncControls);
  for (const element of elements) {
    observer.observe(element, { attributes: true, attributeFilter: namesOf(element) });
  }
  document.addEventListener(
    "astro:before-swap",
    () => {
      ac.abort();
      observer.disconnect();
    },
    { once: true },
  );

  root.querySelector("[data-playground-reset]")?.addEventListener("click", () => {
    root.dispatchEvent(new CustomEvent("playground-reset"));
    elements.forEach((element, index) => {
      for (const name of namesOf(element)) {
        const value = pristine[index]?.getAttribute(name) ?? null;
        const fallback = documented.get(element.localName)?.get(name) ?? "";
        writeAttribute(element, name, name === "text" ? (texts[index] ?? null) : value, fallback);
      }
    });
    if (status) status.textContent = restingStatus;
    syncControls();
  });

  const copyButton = root.querySelector<HTMLElement & { text?: string }>("[data-playground-copy]");
  const restingText = copyButton?.textContent?.trim() ?? "";
  const restingIcon = copyButton?.getAttribute("icon") ?? "";
  let copyTimer = 0;
  copyButton?.addEventListener("click", async () => {
    const copied =
      (await navigator.clipboard?.writeText(markup()).then(
        () => true,
        () => false,
      )) ?? false;
    copyButton.text = copied ? "Copied" : "Copy failed";
    copyButton.setAttribute("icon", copied ? "check" : "warning");
    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copyButton.text = restingText;
      copyButton.setAttribute("icon", restingIcon);
    }, 1500);
  });

  syncControls();
}

export function mountPlaygrounds(): void {
  for (const root of document.querySelectorAll<HTMLElement>("[data-playground]")) {
    if (root.hasAttribute("data-playground-bound")) continue;
    root.setAttribute("data-playground-bound", "");
    mount(root);
  }
}
