import { defineConfig } from "@rstest/core";

export default defineConfig({
  // Process the chart element’s SVG imports with the same asset loader as its browser build.
  output: { bundleDependencies: ["@fluentui/svg-icons"] },
  include: ["**/?(*.){test,spec}.?(c|m)[jt]s?(x)"],
});
