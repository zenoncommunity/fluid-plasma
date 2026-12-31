import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { inflateRawSync } from "node:zlib";

interface Color {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface Value {
  type: string;
  value: unknown;
}

interface Variable {
  id: string;
  name: string;
  collection: string;
  values: Record<string, Value>;
}

interface Collection {
  id: string;
  name: string;
  modes: { id: string; name: string }[];
}

function zipEntry(zip: Buffer, wanted: string): Buffer {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  for (let index = 0; index < count; index += 1) {
    const method = zip.readUInt16LE(offset + 10);
    const size = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (name === wanted) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      return method === 0 ? data : inflateRawSync(data);
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`${wanted} is not in the archive`);
}

const root = new URL("../../../", import.meta.url);
const archive = await readFile(new URL("design/fluid-plasma.figcraft", root));
const { variables } = JSON.parse(zipEntry(archive, "document.json").toString("utf8")) as {
  variables: { collections: Collection[]; variables: Variable[] };
};
const theme = await readFile(new URL("packages/css/theme-plasma.css", root), "utf8");
const fluid = await readFile(new URL("packages/tokens/fluid-tokens.css", root), "utf8");

const byId = new Map(variables.variables.map((variable) => [variable.id, variable]));

function declarations(css: string, selector: string): Map<string, string> {
  const start = css.lastIndexOf(`${selector} {`);
  assert.notEqual(start, -1, `${selector} block missing`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return new Map(
    [...block.matchAll(/^\s*(--fp-[a-z0-9-]+):\s*([^;]+);/gm)].map((match) => [match[1], match[2]]),
  );
}

const themeRoot = declarations(theme, ":where(:root)");
const themeDark = declarations(theme, '[data-mode="dark"]');
const fluidRoot = declarations(fluid, ":root");

function modes(variable: Variable): Value[] {
  const collection = variables.collections.find((entry) => entry.id === variable.collection);
  assert.ok(collection, `${variable.name} has no collection`);
  return collection.modes.map((mode) => variable.values[mode.id]);
}

function channel(value: number): number {
  return Math.round(value * 255);
}

function hexByte(value: number): string {
  return channel(value).toString(16).padStart(2, "0");
}

function cssColor(value: Value): string {
  if (value.type === "alias") {
    const target = byId.get(value.value as string);
    assert.ok(target, "alias points at an unknown variable");
    return `var(--${target.name})`;
  }
  if (value.type === "color") {
    const { r, g, b, a } = value.value as Color;
    if (channel(a) === 255) return `#${hexByte(r)}${hexByte(g)}${hexByte(b)}`;
    return `rgb(${channel(r)} ${channel(g)} ${channel(b)} / ${a.toFixed(2)})`;
  }
  const raw = value as unknown as { variable?: string; opacity?: number; value?: unknown };
  const bound = (raw.value ?? raw) as { variable?: string; opacity?: number };
  const target = byId.get(bound.variable ?? "");
  assert.ok(target && bound.opacity !== undefined, `unhandled value ${JSON.stringify(value)}`);
  return `color-mix(in srgb, var(--${target.name}) ${Math.round(bound.opacity * 100)}%, transparent)`;
}

function themed(light: string, dark: string): string {
  return light === dark ? light : `light-dark(${light}, ${dark})`;
}

const byCollection = (name: string): Variable[] => {
  const collection = variables.collections.find((entry) => entry.name === name);
  assert.ok(collection, `collection ${name} missing`);
  return variables.variables.filter((variable) => variable.collection === collection.id);
};

test("figcraft holds 187 variables in the Color, Size and Button collections", () => {
  assert.equal(variables.variables.length, 187);
  assert.equal(byCollection("Color").length, 134);
  assert.equal(byCollection("Size").length, 44);
  assert.equal(byCollection("Button").length, 9);
});

test("every Color and Button variable matches theme-plasma.css in both modes", () => {
  const checked = [...byCollection("Color"), ...byCollection("Button")].filter(
    (variable) => !/^fp-(?:shadow|vault)-/.test(variable.name),
  );
  assert.equal(checked.length, 133);
  for (const variable of checked) {
    const [light, dark] = modes(variable).map(cssColor);
    assert.equal(themeRoot.get(`--${variable.name}`), themed(light, dark), variable.name);
  }
});

test("every shadow colour variable matches its layer in the light and dark lanes", () => {
  const shadows = byCollection("Color").filter((variable) =>
    variable.name.startsWith("fp-shadow-"),
  );
  assert.equal(shadows.length, 5);
  for (const variable of shadows) {
    const [, level, layer] = /^fp-shadow-(\d)-color-(\d)$/.exec(variable.name) ?? [];
    const lanes = [themeRoot, themeDark];
    modes(variable).forEach((value, mode) => {
      const { r, g, b, a } = value.value as Color;
      const layers = lanes[mode].get(`--fp-shadow-${level}`)?.split(", ") ?? [];
      const actual = layers[Number(layer) - 1];
      if (channel(a) === 0) {
        assert.equal(actual, undefined, `${variable.name} is transparent and must add no layer`);
        return;
      }
      const expected = `#${hexByte(r)}${hexByte(g)}${hexByte(b)}${hexByte(a)}`;
      assert.ok(actual?.endsWith(expected), `${variable.name}: ${actual} lacks ${expected}`);
    });
  }
});

test("every Size variable is emitted, and the unscaled ones match exactly", () => {
  const fluidScale = /^fp-(?:fsize|space|control-height)-/;
  const percent = /-opacity$/;
  for (const variable of byCollection("Size")) {
    const name = `--${variable.name}`;
    const actual = themeRoot.get(name) ?? fluidRoot.get(name);
    assert.ok(actual !== undefined, `${name} is not emitted`);
    if (fluidScale.test(variable.name)) continue;
    const [desktop, mobile] = modes(variable).map((value) => value.value as number);
    assert.equal(desktop, mobile, `${name} differs between Desktop and Mobile`);
    const unit = desktop === 0 && variable.name.startsWith("fp-radius-") ? "" : "px";
    const expected = percent.test(variable.name) ? `${desktop / 100}` : `${desktop}${unit}`;
    assert.equal(actual, expected, name);
  }
});
