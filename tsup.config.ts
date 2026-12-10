import { defineConfig } from "tsup";

export default defineConfig({
  entry: { main: "src/cli.ts" },
  format: ["esm"],
  target: "esnext",
  platform: "node",
  bundle: true,
  minify: true,
  clean: true,
  sourcemap: false,
  outDir: "dist",
  external: ["@llamaindex/liteparse"],
  noExternal: ["commander", "picocolors", "ora"],
  banner: { js: "#!/usr/bin/env bun" },
});
