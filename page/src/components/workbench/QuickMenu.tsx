import {
  makeStyles,
  Portal,
  Toolbar,
  tokens,
} from "@fluentui/react-components";
import type { BBox, Command, Node } from "@molcrafts/molplot/semantic";
import { type RefObject, useEffect, useRef, useState } from "react";
import { LineControls } from "@/components/workbench/LineControls";
import { editArtist } from "@/lib/edits";
import type { HostResult } from "@/lib/host";
import { placeQuickMenu, quickMenuObstacles } from "@/lib/quick-menu";

export function QuickMenu({
  node,
  dpi,
  paperRef,
  stageRef,
  anchor,
  onApply,
  paths,
  boxes,
}: {
  node: Node;
  dpi: number;
  paths: NonNullable<HostResult["paths"]>;
  boxes: { id: string; role: string; box: BBox }[];
  stageRef: RefObject<HTMLDivElement | null>;
  paperRef: RefObject<HTMLDivElement | null>;
  anchor: { x: number; y: number };
  onApply: (command: Omit<Command, "baseRevision">) => Promise<boolean>;
}) {
  const styles = useStyles();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (closed) return;
    const paperElement = paperRef.current;
    const menuElement = ref.current;
    const viewport = paperElement?.closest<HTMLElement>(
      '[aria-label="Figure canvas"]',
    );
    const stage = stageRef.current;
    if (!paperElement || !menuElement || !viewport || !stage) return;
    const sync = () => {
      const paper = paperElement.getBoundingClientRect();
      const menu = menuElement.getBoundingClientRect();
      const at = {
        x: paper.left + anchor.x * paper.width,
        y: paper.top + anchor.y * paper.height,
      };
      const frame = { x: paper.x, y: paper.y, w: paper.width, h: paper.height };
      const obstacles = quickMenuObstacles(paths, boxes, frame);
      // Matplotlib can emit text either as SVG text or as paths in a text group.
      const keepClear: BBox[] = [];
      for (const element of stage.querySelectorAll(
        '[data-ruler], svg [id^="text_"], svg text',
      )) {
        const r = element.getBoundingClientRect();
        if (r.width && r.height)
          keepClear.push({
            x: r.x - 4,
            y: r.y - 4,
            w: r.width + 8,
            h: r.height + 8,
          });
      }
      const canvas = stage.getBoundingClientRect();
      const area = {
        x: Math.max(0, canvas.left),
        y: Math.max(0, canvas.top),
        w: Math.min(window.innerWidth, canvas.right) - Math.max(0, canvas.left),
        h:
          Math.min(window.innerHeight, canvas.bottom) - Math.max(0, canvas.top),
      };
      const next = placeQuickMenu(
        at,
        area,
        { w: menu.width, h: menu.height },
        keepClear,
        obstacles,
      );
      setPosition((current) =>
        current?.x === next?.x && current?.y === next?.y ? current : next,
      );
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(paperElement);
    observer.observe(menuElement);
    observer.observe(viewport);
    window.addEventListener("scroll", sync, true);
    window.addEventListener("resize", sync);
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (ref.current?.contains(document.activeElement)) viewport.focus();
        setClosed(true);
      }
    };
    const onOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !ref.current?.contains(event.target)
      )
        setClosed(true);
    };
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onEscape);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", sync, true);
      window.removeEventListener("resize", sync);
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onEscape);
    };
  }, [paperRef, stageRef, anchor, closed, paths, boxes]);
  if (closed) return null;
  return (
    <Portal>
      <Toolbar
        size="small"
        ref={ref}
        aria-label="Quick line adjustments"
        className={styles.quick}
        style={{
          left: position?.x ?? 0,
          top: position?.y ?? 0,
          visibility: position ? "visible" : "hidden",
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onPointerMove={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onWheel={(event) => event.stopPropagation()}
      >
        <LineControls
          dpi={dpi}
          node={node}
          onSet={editArtist(node.id, onApply)}
          surface="quick"
        />
      </Toolbar>
    </Portal>
  );
}

const useStyles = makeStyles({
  quick: {
    position: "fixed",
    zIndex: 1,
    maxWidth: "calc(100vw - 20px)",
    gap: tokens.spacingHorizontalXXS,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow8,
  },
});
