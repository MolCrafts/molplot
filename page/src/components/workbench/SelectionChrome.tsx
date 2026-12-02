import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import type { BBox, Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import {
  figurePaper,
  paperSelection,
  paperSelectionTint,
} from "@/lib/figure-colors";
import { clampBox } from "@/lib/overlay";
import { bboxOf, canMove } from "@/lib/scene";
import { axisStrip, axisWhich, chromeKind, SELECTION } from "@/lib/selection";

type HandleLayout = "corners" | "ends-x" | "ends-y" | "none";

/**
 * Photoshop transform box / Origin object chrome for the selected node.
 * Series path chrome lives in svg-pen; this paints paper-space frames.
 */
export function SelectionChrome({
  node,
  preview,
  panelBox,
}: {
  node: Node;
  preview?: BBox;
  panelBox?: BBox;
}): JSX.Element | null {
  const kind = chromeKind(node);
  if (kind === "path" || kind === "none") return null;

  if (kind === "axis-x" || kind === "axis-y") {
    const host = panelBox ?? preview ?? bboxOf(node);
    if (!host) return null;
    const { box } = clampBox(axisStrip(host, axisWhich(node)));
    return (
      <Frame
        nodeId={node.id}
        box={box}
        dashed={false}
        handles={kind === "axis-y" ? "ends-y" : "ends-x"}
        bar
      />
    );
  }

  const raw = preview ?? bboxOf(node);
  if (!raw) return null;
  const { box, clipped } = clampBox(raw);
  const movable = canMove(node) && !clipped;

  if (kind === "figure") {
    return <Frame nodeId={node.id} box={box} dashed inset={3} handles="none" />;
  }

  return (
    <Frame
      nodeId={node.id}
      box={box}
      inset={
        kind === "box" && !clipped
          ? `calc(-1 * ${tokens.spacingHorizontalSNudge})`
          : 0
      }
      dashed={clipped}
      handles={movable ? "corners" : "none"}
    />
  );
}

function handleSpots(layout: HandleLayout): { left: string; top: string }[] {
  if (layout === "corners") {
    return [
      { left: "0%", top: "0%" },
      { left: "50%", top: "0%" },
      { left: "100%", top: "0%" },
      { left: "0%", top: "50%" },
      { left: "100%", top: "50%" },
      { left: "0%", top: "100%" },
      { left: "50%", top: "100%" },
      { left: "100%", top: "100%" },
    ];
  }
  if (layout === "ends-x") {
    return [
      { left: "0%", top: "50%" },
      { left: "100%", top: "50%" },
    ];
  }
  if (layout === "ends-y") {
    return [
      { left: "50%", top: "0%" },
      { left: "50%", top: "100%" },
    ];
  }
  return [];
}

function Frame({
  nodeId,
  box,
  dashed,
  handles,
  inset = 0,
  bar,
}: {
  nodeId: string;
  box: BBox;
  dashed: boolean;
  handles: HandleLayout;
  inset?: number | string;
  bar?: boolean;
}): JSX.Element {
  const styles = useStyles();
  return (
    <div
      data-node={nodeId}
      className={styles.frame}
      style={{
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${box.w * 100}%`,
        height: `${box.h * 100}%`,
      }}
    >
      <div
        className={mergeClasses(
          styles.border,
          dashed && styles.dashed,
          bar && styles.bar,
        )}
        style={{ inset }}
      >
        {handleSpots(handles).map((spot) => (
          <span
            key={`${spot.left}-${spot.top}`}
            className={styles.handle}
            style={{
              left: spot.left,
              top: spot.top,
            }}
          />
        ))}
      </div>
    </div>
  );
}

const useStyles = makeStyles({
  frame: { pointerEvents: "none", position: "absolute" },
  border: {
    position: "absolute",
    boxSizing: "border-box",
    border: `${tokens.strokeWidthThin} solid ${paperSelection}`,
  },
  dashed: {
    border: `${tokens.strokeWidthThin} dashed ${paperSelection}`,
  },
  bar: { backgroundColor: paperSelectionTint },
  handle: {
    boxSizing: "border-box",
    width: `${SELECTION.handlePx}px`,
    height: `${SELECTION.handlePx}px`,
    transform: "translate(-50%, -50%)",
    position: "absolute",
    border: `${tokens.strokeWidthThin} solid ${paperSelection}`,
    backgroundColor: figurePaper,
  },
});
