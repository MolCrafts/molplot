import { pluginReact } from "@rsbuild/plugin-react";
import { defineConfig } from "@rstest/core";

export default defineConfig({
  pool: { maxWorkers: 4 },
  plugins: [pluginReact()],
  testEnvironment: "happy-dom",
  include: ["tests/**/?(*.){test,spec}.?(c|m)[jt]s?(x)"],
});
