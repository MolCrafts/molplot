import { createCSSRuleFromTheme } from "@fluentui/react-components";
import { useLayoutEffect } from "react";
import { workbenchTheme } from "./brand";
import "./document.css";

export function useDocumentTheme(dark: boolean) {
  const theme = workbenchTheme(dark);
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
