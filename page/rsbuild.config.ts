import path from "node:path";
import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";

const pythonDev = process.env.MOLPLOT_PYTHON_DEV === "1";
const embedded = process.env.npm_lifecycle_event === "build:embedded";
const distRoot = embedded
  ? path.resolve(import.meta.dirname, "../core/dist/workbench")
  : pythonDev
    ? path.join("..", "python", "src", "molplot", "host", "dist")
    : "dist";

export default defineConfig({
  plugins: [pluginReact()],
  html: {
    template: "./public/index.html",
  },
  server: {
    port: Number(process.env.MOLPLOT_PORT ?? 3001),
    proxy: {
      "/api": "http://127.0.0.1:8765",
    },
  },
  output: {
    assetPrefix: embedded ? "./" : "/",
    distPath: {
      root: distRoot,
      js: "js",
      jsAsync: "js/async",
      css: "css",
      cssAsync: "css/async",
    },
    cleanDistPath: true,
  },
});
