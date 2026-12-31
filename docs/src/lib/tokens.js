import themeCss from "../../../packages/css/theme-plasma.css?raw";
import fluidCss from "../../../packages/tokens/fluid-tokens.css?raw";

function firstBlock(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) return "";
  return css.slice(start, css.indexOf("\n}", start));
}

function declarations(block) {
  const tokens = new Map();
  for (const [, name, value] of block.matchAll(/(--fp-[a-z0-9-]+):\s*([^;]+);/g)) {
    tokens.set(name, value.trim());
  }
  return tokens;
}

function splitModes(value) {
  const match = value.match(/^light-dark\((.+),\s*(.+)\)$/);
  return match ? { light: match[1], dark: match[2] } : { light: value, dark: value };
}

const fluid = declarations(firstBlock(fluidCss, ":root"));
const theme = declarations(firstBlock(themeCss, ":where(:root)"));

export function fluidTokens(prefix) {
  return [...fluid]
    .filter(([name]) => name.startsWith(prefix))
    .map(([name, value]) => ({ name, value }));
}

export function themeTokens(prefix) {
  return [...theme]
    .filter(([name]) => name.startsWith(prefix))
    .map(([name, value]) => ({ name, value, ...splitModes(value) }));
}
