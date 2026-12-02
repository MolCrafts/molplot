import { teamsHighContrastTheme } from "@fluentui/react-components";
import { dark, light } from "../../../core/src/brand";
export function workbenchTheme(darkMode: boolean, forced: boolean) {
  return forced ? teamsHighContrastTheme : darkMode ? dark : light;
}
