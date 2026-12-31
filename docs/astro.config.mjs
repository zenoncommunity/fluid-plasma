import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://fp.zenon.community",
  compressHTML: true,
  build: {
    format: "directory",
  },
  server: {
    port: Number.parseInt(globalThis.process?.env?.PORT ?? "5173", 10),
  },
  vite: {
    server: {
      strictPort: true,
    },
    ssr: {
      noExternal: ["@znn/fp", "@znn/fp-icons"],
    },
    optimizeDeps: {
      exclude: [
        "prismjs/components/prism-core.js",
        "prismjs/components/prism-bash.js",
        "prismjs/components/prism-clike.js",
        "prismjs/components/prism-css.js",
        "prismjs/components/prism-javascript.js",
        "prismjs/components/prism-json.js",
        "prismjs/components/prism-markup.js",
        "prismjs/components/prism-typescript.js",
      ],
    },
  },
});
