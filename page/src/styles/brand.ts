import { dark, light } from "../../../core/src/brand";

/**
 * The family teal theme (C2.7). Forced colors need no theme of their own:
 * Fluent components carry their forced-colors styles (C2.6).
 */
export function workbenchTheme(darkMode: boolean) {
  return darkMode ? dark : light;
}
