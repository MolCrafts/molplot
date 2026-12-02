import {
  createFocusOutlineStyle,
  makeStyles,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { PanelLeftRegular, PanelRightRegular } from "@fluentui/react-icons";
import { type ReactNode, useState } from "react";
import {
  Group,
  Panel,
  Separator,
  useDefaultLayout,
  usePanelRef,
} from "react-resizable-panels";
import { useIsNarrow } from "@/hooks/use-is-narrow";

import { ProductMark } from "../workbench/ProductMark";
import { WorkbenchSidePanel } from "./workbench-side-panel";

const useStyles = makeStyles({
  shell: {
    height: "100dvh",
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  header: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    height: "40px",
    boxSizing: "border-box",
    gap: tokens.spacingHorizontalXS,
    paddingInline: tokens.spacingHorizontalS,
    position: "relative",
    backgroundColor: tokens.colorNeutralBackground3,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },

  center: { position: "relative", height: "100%", minHeight: 0 },
  notices: {
    position: "absolute",
    insetInline: tokens.spacingHorizontalL,
    top: tokens.spacingVerticalM,
    zIndex: 2,
    display: "grid",
    gap: tokens.spacingVerticalXS,
  },
  workspace: { flexGrow: 1, minHeight: 0 },
  separator: {
    width: tokens.strokeWidthThin,
    display: "grid",
    placeItems: "center",
    zIndex: 1,
    "::before": {
      content: '""',
      position: "absolute",
      width: tokens.spacingHorizontalXXL,
      insetBlock: 0,
      left: "50%",
      transform: "translateX(-50%)",
    },
    "::after": {
      content: '""',
      width: tokens.strokeWidthThin,
      height: "100%",
      backgroundColor: tokens.colorNeutralStroke2,
    },
    position: "relative",
    ...createFocusOutlineStyle(),
  },
});
export function WorkbenchShell({
  notice,

  toolbar,
  ribbon,
  left,
  right,
  canvas,
}: {
  notice: ReactNode;

  toolbar: (panelControls: ReactNode) => ReactNode;
  ribbon: ReactNode;
  left: ReactNode;
  right: ReactNode;
  canvas: ReactNode;
}) {
  const styles = useStyles();
  const [ref, narrow, width] = useIsNarrow();
  const leftRef = usePanelRef(),
    rightRef = usePanelRef();
  const [collapsed, setCollapsed] = useState({ left: false, right: false });
  const [drawer, setDrawer] = useState<"left" | "right" | null>(null);
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: "molplot-editor",
    panelIds: right ? ["left", "canvas", "right"] : ["left", "canvas"],
  });
  const limits = {
    collapsible: true,
    minSize: "12rem",
    maxSize: "24rem",
  };
  const center = (
    <div className={styles.center}>
      {canvas}
      <div className={styles.notices}>{notice}</div>
    </div>
  );
  const panelControls = (["left", "right"] as const).map((side) => {
    const available = side === "left" || Boolean(right);
    const checked = available && (narrow ? drawer === side : !collapsed[side]);
    const label = narrow ? `Open ${side} panel` : `Toggle ${side} panel`;
    const panel = side === "left" ? leftRef : rightRef;
    return (
      <Tooltip key={side} content={label} relationship="label">
        <ToggleButton
          disabled={!available}
          disabledFocusable={!available}
          size="small"
          appearance="subtle"
          aria-label={label}
          checked={checked}
          icon={side === "left" ? <PanelLeftRegular /> : <PanelRightRegular />}
          onClick={() => {
            if (narrow) setDrawer(checked ? null : side);
            else if (panel.current?.isCollapsed()) panel.current.expand();
            else panel.current?.collapse();
          }}
        />
      </Tooltip>
    );
  });
  return (
    <main ref={ref} className={styles.shell}>
      <header className={styles.header}>
        <ProductMark />
        {toolbar(panelControls)}
      </header>
      {ribbon}
      <div className={styles.workspace}>
        {width === 0 ? null : narrow ? (
          <>
            {center}
            <WorkbenchSidePanel
              label="Figure navigation"
              side="left"
              drawer
              open={drawer === "left"}
              onClose={() => setDrawer(null)}
            >
              {left}
            </WorkbenchSidePanel>
            <WorkbenchSidePanel
              label="Inspector"
              side="right"
              drawer
              open={drawer === "right"}
              onClose={() => setDrawer(null)}
            >
              {right}
            </WorkbenchSidePanel>
          </>
        ) : (
          <Group
            key={right ? "with-inspector" : "without-inspector"}
            id="molplot-editor"
            orientation="horizontal"
            resizeTargetMinimumSize={{ fine: 24, coarse: 24 }}
            defaultLayout={defaultLayout}
            onLayoutChanged={onLayoutChanged}
          >
            <Panel
              id="left"
              panelRef={leftRef}
              onResize={(size) =>
                setCollapsed((s) =>
                  s.left === (size.inPixels === 0)
                    ? s
                    : { ...s, left: size.inPixels === 0 },
                )
              }
              defaultSize={width >= 1920 ? "288px" : "264px"}
              {...limits}
            >
              <WorkbenchSidePanel label="Figure navigation" side="left">
                {left}
              </WorkbenchSidePanel>
            </Panel>
            <Separator
              className={styles.separator}
              aria-label="Resize left panel"
            />
            <Panel id="canvas" minSize="30%">
              {center}
            </Panel>
            {Boolean(right) && (
              <>
                <Separator
                  className={styles.separator}
                  aria-label="Resize right panel"
                />
                <Panel
                  id="right"
                  panelRef={rightRef}
                  onResize={(size) =>
                    setCollapsed((s) =>
                      s.right === (size.inPixels === 0)
                        ? s
                        : { ...s, right: size.inPixels === 0 },
                    )
                  }
                  defaultSize={width >= 1920 ? "384px" : "320px"}
                  {...limits}
                >
                  <WorkbenchSidePanel label="Inspector" side="right">
                    {right}
                  </WorkbenchSidePanel>
                </Panel>
              </>
            )}
          </Group>
        )}
      </div>
    </main>
  );
}
