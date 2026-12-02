import { createCSSRuleFromTheme } from "@fluentui/react-components";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { workbenchTheme } from "./brand";
import "./document.css";

const forcedColors = window.matchMedia("(forced-colors: active)");
function subscribe(change: () => void) {
  forcedColors.addEventListener("change", change);
  return () => forcedColors.removeEventListener("change", change);
}

export function useDocumentTheme(dark: boolean) {
  const forced = useSyncExternalStore(subscribe, () => forcedColors.matches);
  const theme = workbenchTheme(dark, forced);
  useLayoutEffect(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(createCSSRuleFromTheme("body", theme));
    sheet.insertRule(`body { color-scheme: ${dark ? "dark" : "light"} }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (item) => item !== sheet,
      );
    };
  }, [dark, theme]);
  return theme;
}
