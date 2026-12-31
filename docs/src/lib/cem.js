import cem from "../../../packages/components/custom-elements.json";
import iconographyCem from "../../../packages/iconography/custom-elements.json";

const rawDeclarationsByTag = new Map();
const parsedDeclarationsByTag = new Map();
for (const module of [...(cem.modules ?? []), ...(iconographyCem.modules ?? [])]) {
  for (const decl of module.declarations ?? []) {
    if (decl.tagName) rawDeclarationsByTag.set(decl.tagName, decl);
  }
}

const LIFECYCLE_METHODS = new Set([
  "connectedCallback",
  "disconnectedCallback",
  "attributeChangedCallback",
  "adoptedCallback",
  "render",
  "firstUpdated",
  "updated",
  "willUpdate",
  "requestUpdate",
  "checkValidity",
  "reportValidity",
  "setState",
]);

const FORWARDED = "Forwarded from the inner control.";

const TEXT_DESCRIPTION =
  "Text content. Captured from the element's children on first render; set it as an attribute or property to change it later.";

function unquote(value) {
  if (typeof value !== "string") return value;
  return value.replace(/^"(.*)"$/, "$1");
}

export function apiDeclaration(tag) {
  const existing = parsedDeclarationsByTag.get(tag);
  if (existing) return existing;
  const decl = rawDeclarationsByTag.get(tag);
  if (!decl) {
    throw new Error(
      `[cem] <${tag}> has no declaration in the packages' custom-elements.json — run \`npm run cem\` or pick a documented tag`,
    );
  }
  const fields = new Map();
  const methods = [];
  for (const member of decl.members ?? []) {
    if (member.static || member.privacy === "private" || member.privacy === "protected") continue;
    if (member.kind === "field" && member.name && !member.name.startsWith("#")) {
      fields.set(member.name, {
        name: member.name,
        type: member.type?.text ?? "unknown",
        default: member.default === undefined ? "—" : unquote(member.default),
        description: member.description ?? "",
      });
    }
    if (member.kind === "method" && member.name && !LIFECYCLE_METHODS.has(member.name)) {
      methods.push({ name: member.name, description: member.description ?? "" });
    }
  }
  const attributeNames = new Set((decl.attributes ?? []).map((a) => a.name));
  const result = {
    tagName: decl.tagName,
    className: decl.name,
    attributes: (decl.attributes ?? []).map((a) => ({
      name: a.name,
      type: fields.get(a.name)?.type ?? "string",
      default: fields.get(a.name)?.default ?? "—",
      description:
        a.name === "text"
          ? TEXT_DESCRIPTION
          : (a.description ?? fields.get(a.name)?.description ?? ""),
    })),
    properties: [...fields.values()].filter((f) => !attributeNames.has(f.name)),
    events: (decl.events ?? []).map((e) => ({
      name: e.name,
      description: e.description || (e.name === "focus" || e.name === "blur" ? FORWARDED : ""),
    })),
    methods,
    slots: (decl.slots ?? []).map((s) => ({
      name: s.name === "" ? "(default)" : s.name,
      description: s.description ?? "",
    })),
    cssParts: (decl.cssParts ?? []).map((p) => ({
      name: p.name,
      description: p.description ?? "",
    })),
    cssProperties: (decl.cssProperties ?? []).map((p) => ({
      name: p.name,
      default: p.default ?? "—",
      description: p.description ?? "",
    })),
  };
  parsedDeclarationsByTag.set(tag, result);
  return result;
}
