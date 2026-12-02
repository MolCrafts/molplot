import {
  Button,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  makeStyles,
  OverlayDrawer,
  Tooltip,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import type { ReactNode } from "react";

const useStyles = makeStyles({
  pane: { height: "100%", overflowY: "auto" },
  drawer: { maxWidth: "100vw" },
});
export function WorkbenchSidePanel({
  children,
  drawer,
  open,
  label,
  side,
  onClose,
}: {
  children: ReactNode;
  drawer?: boolean;
  open?: boolean;
  label: string;
  side: "left" | "right";
  onClose?: () => void;
}) {
  const styles = useStyles();
  if (!drawer)
    return (
      <aside className={styles.pane} aria-label={label}>
        {children}
      </aside>
    );
  return (
    <OverlayDrawer
      className={styles.drawer}
      position={side === "left" ? "start" : "end"}
      open={open}
      aria-label={label}
      onOpenChange={(_, d) => {
        if (!d.open) onClose?.();
      }}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={
            <Tooltip content="Close side panel" relationship="label">
              <Button
                appearance="subtle"
                aria-label="Close side panel"
                icon={<DismissRegular />}
                onClick={onClose}
              />
            </Tooltip>
          }
        >
          {label}
        </DrawerHeaderTitle>
      </DrawerHeader>
      <DrawerBody>{children}</DrawerBody>
    </OverlayDrawer>
  );
}
