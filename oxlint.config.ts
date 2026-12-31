import { defineConfig } from "oxlint";

export default defineConfig({
  ignorePatterns: [
    "**/dist/**",
    "**/node_modules/**",
    "**/.astro/**",
    "skills/**",
    "packages/fonts/**",
    "packages/tokens/fluid-tokens.css",
    "registry/**",
  ],
  options: {
    reportUnusedDisableDirectives: "error",
  },
  jsPlugins: ["./lint/no-comments.mjs"],
  rules: {
    "local/no-comments": "error",
    "typescript/no-explicit-any": "error",
    "typescript/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
    "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    "no-empty": ["error", { allowEmptyCatch: true }],
    "unicorn/no-useless-spread": "off",
  },
  overrides: [
    {
      files: ["packages/*/src/**/*.ts"],
      rules: {
        "local/no-comments": ["error", { allowJSDoc: true }],
      },
    },
  ],
});
