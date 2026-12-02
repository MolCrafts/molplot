import {
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  ToolbarButton,
  Tooltip,
} from "@fluentui/react-components";
import { DarkThemeRegular } from "@fluentui/react-icons";
import type { ColorPreference } from "../../hooks/useColorMode";

export function ThemeMenu({
  preference,
  onChooseMode,
}: {
  preference: ColorPreference;
  onChooseMode: (mode: ColorPreference) => void;
}) {
  return (
    <Menu checkedValues={{ mode: [preference] }}>
      <Tooltip content="Theme" relationship="label">
        <MenuTrigger disableButtonEnhancement>
          <ToolbarButton aria-label="Theme" icon={<DarkThemeRegular />} />
        </MenuTrigger>
      </Tooltip>
      <MenuPopover>
        <MenuList>
          {(["system", "light", "dark"] as const).map((mode) => (
            <MenuItemRadio
              name="mode"
              value={mode}
              key={mode}
              onClick={() => onChooseMode(mode)}
            >
              {mode === "system"
                ? "System"
                : mode === "light"
                  ? "Light"
                  : "Dark"}
            </MenuItemRadio>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
