export default {
  manifestSrc: "packages/components/custom-elements.json",
  exclude: ["node_modules/**", "dist/**", "build/**", ".astro/**"],
  diagnosticSeverity: {
    invalidBoolean: "error",
    invalidNumber: "error",
    invalidAttributeValue: "error",
    deprecatedAttribute: "warning",
    deprecatedElement: "warning",
    duplicateAttribute: "error",
    unknownElement: "hint",
    unknownAttribute: "hint",
  },
  debug: false,
};
