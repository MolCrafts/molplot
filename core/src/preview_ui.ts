import "@fluentui/web-components/tooltip/define.js";
import { Button, ButtonDefinition, setTheme } from "@fluentui/web-components";
import { dark, light } from "./brand";

export function themeChartHost(host: HTMLElement, darkMode: boolean) {
  if (!customElements.get("fluent-button")) Button.define(ButtonDefinition);
  setTheme(darkMode ? dark : light, host);
}
