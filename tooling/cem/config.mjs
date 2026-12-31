export const cemConfigs = {
  "packages/components": {
    srcDir: "src",
    outfile: "custom-elements.json",
    plugins: ["fp-heritage", "fp-statics", "cem-inheritance"],
    excludeDirs: ["motion"],
    fullApi: ["attributes", "events", "slots"],
  },
  "packages/iconography": {
    srcDir: "src",
    outfile: "custom-elements.json",
    plugins: ["fp-define"],
    excludeDirs: ["brand", "color", "icons"],
    fullApi: ["attributes"],
  },
};
