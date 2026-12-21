import {
  Caption1,
  createFocusOutlineStyle,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  makeStyles,
  mergeClasses,
  Spinner,
  tokens,
} from "@fluentui/react-components";
import type {
  JSX,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { type RefObject, useImperativeHandle, useRef, useState } from "react";
import type { DatumRef } from "@/components/workbench/DataPanel";
import { FigureRulers } from "@/components/workbench/FigureRulers";
import { QuickMenu } from "@/components/workbench/QuickMenu";
import { SelectionChrome } from "@/components/workbench/SelectionChrome";
import type { ApplyEdit } from "@/lib/edits";
import { figurePaper } from "@/lib/figure-colors";
import { formatFigureSize } from "@/lib/format";
import type { HostResult } from "@/lib/host";
import {
  bboxOf,
  editState,
  findByRole,
  findNode,
  nodeDpi,
  nodePath,
  nodeTitle,
  walk,
} from "@/lib/scene";
import { pickArtist } from "./canvas/pickArtist";
import { useArtistDrag } from "./canvas/useArtistDrag";
import { useCanvasNavigation } from "./canvas/useCanvasNavigation";
import { useFigureSvg } from "./canvas/useFigureSvg";
import { usePaperRulers } from "./canvas/usePaperRulers";

export function FigureCanvas({
  readonly,
  result,
  selectedId,
  highlighted,
  grid,
  fitRef,
  onSelect,
  onEditText,
  onApply,
  applying,
}: {
  readonly?: boolean;
  result: HostResult;
  selectedId: string | null;
  highlighted: DatumRef | null;
  grid: boolean;
  fitRef: RefObject<(() => void) | null>;
  onSelect: (id: string | null) => void;
  /** Double-click on editable text. */
  onEditText?: (id: string) => void;
  onApply: ApplyEdit;
  applying: boolean;
}): JSX.Element {
  const styles = useStyles();
  const pageRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rulers = usePaperRulers();
  const { paperRef, paperPx, cursorXRef, cursorYRef } = rulers;
  const navigation = useCanvasNavigation();
  useImperativeHandle(fitRef, () => navigation.fit);
  const { pan } = navigation;
  const drag = useArtistDrag(onApply);
  const size = useFigureSvg(pageRef, result, selectedId, highlighted);
  const [menuClick, setMenuClick] = useState<{
    id: string;
    x: number;
    y: number;
    seq: number;
  } | null>(null);
  const titleNode = findByRole(result.scene.root, "title")[0];
  const caption = titleNode ? nodeTitle(titleNode) : "Figure";
  const selected = selectedId
    ? findNode(result.scene.root, selectedId)
    : undefined;

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    event.currentTarget.focus({ preventScroll: true });
    event.preventDefault();
    if (navigation.start(event)) return;
    const host = pageRef.current;
    if (!host) return;
    const page = host.getBoundingClientRect();
    const hit = pickArtist(
      result.scene.root,
      host,
      page,
      event,
      result.hitBoxes,
    );
    onSelect(hit?.node.id ?? null);
    if (hit) {
      setMenuClick((previous) => ({
        id: hit.node.id,
        ...hit.point,
        seq: (previous?.seq ?? 0) + 1,
      }));
      if (!readonly) drag.start(hit.node, page, event);
    }
  }
  function doubleClick(event: ReactMouseEvent<HTMLDivElement>) {
    const host = pageRef.current;
    if (readonly || !host || !onEditText) return;
    const hit = pickArtist(
      result.scene.root,
      host,
      host.getBoundingClientRect(),
      event,
      result.hitBoxes,
    );
    if (hit && editState(hit.node, "text", "content") === "editable")
      onEditText(hit.node.id);
  }
  function pointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    navigation.end();
    drag.finish(event);
  }
  return (
    <Menu openOnContext>
      <MenuTrigger disableButtonEnhancement>
        <div
          role="application"
          aria-label="Figure canvas"
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown + - Escape f"
          tabIndex={0}
          onKeyDown={(e) => navigation.keyDown(e, () => onSelect(null))}
          onKeyUp={navigation.keyUp}
          onBlur={navigation.release}
          className={mergeClasses(styles.canvas, grid && styles.grid)}
          onPointerDown={pointerDown}
          onDoubleClick={doubleClick}
          onPointerMove={(e) => {
            rulers.syncRulerCursor(e.clientX, e.clientY);
            if (!navigation.move(e)) drag.move(e);
          }}
          onPointerUp={pointerEnd}
          onPointerCancel={pointerEnd}
          onPointerLeave={rulers.hideCursor}
          onWheel={(e) => navigation.zoom(e.deltaY < 0 ? 1.08 : 0.92)}
          onDragStart={(e) => e.preventDefault()}
        >
          <div className={styles.caption}>
            {applying && <Spinner size="extra-tiny" label="Applying change…" />}
            <Caption1>{formatFigureSize(size.widthMm, size.heightMm)}</Caption1>
          </div>
          <div ref={stageRef} className={styles.stage}>
            <div
              className={styles.sheet}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${pan.scale})`,
              }}
            >
              <FigureRulers
                widthMm={size.widthMm}
                heightMm={size.heightMm}
                widthPx={paperPx.w}
                heightPx={paperPx.h}
                cursorXRef={cursorXRef}
                cursorYRef={cursorYRef}
              >
                <div
                  ref={paperRef}
                  className={styles.paper}
                  style={{ backgroundColor: result.surfaceColor }}
                >
                  <div
                    ref={pageRef}
                    className={styles.svgHost}
                    role="img"
                    aria-label={caption}
                  />
                  <div className={styles.overlay}>
                    {selected ? (
                      <SelectionChrome
                        node={selected}
                        preview={
                          drag.preview?.id === selected.id
                            ? drag.preview.box
                            : undefined
                        }
                        panelBox={
                          selected.role === "axis"
                            ? bboxOf(
                                [...nodePath(result.scene.root, selected.id)]
                                  .reverse()
                                  .find((item) => item.role === "panel") ??
                                  selected,
                              )
                            : undefined
                        }
                      />
                    ) : null}
                  </div>
                </div>
              </FigureRulers>
            </div>
          </div>
          {!readonly &&
            selected?.role === "series" &&
            menuClick?.id === selected.id &&
            selected.components.stroke && (
              <QuickMenu
                dpi={nodeDpi(result, selected.id)}
                key={`${selected.id}-${menuClick.seq}`}
                node={selected}
                paths={result.paths ?? {}}
                boxes={walk(result.scene.root).flatMap((node) => {
                  const box = bboxOf(node);
                  return box ? [{ id: node.id, role: node.role, box }] : [];
                })}
                paperRef={paperRef}
                stageRef={stageRef}
                onApply={onApply}
                anchor={menuClick}
              />
            )}
        </div>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {navigation.commands.map((command) => (
            <MenuItem
              key={command.key}
              secondaryContent={command.hint}
              onClick={command.run}
            >
              {command.label}
            </MenuItem>
          ))}
          <MenuItem secondaryContent="Esc" onClick={() => onSelect(null)}>
            Clear selection
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

const useStyles = makeStyles({
  canvas: {
    position: "relative",
    height: "100%",
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    backgroundColor: tokens.colorNeutralBackground3,
    ...createFocusOutlineStyle(),
  },
  grid: {
    backgroundImage: `linear-gradient(to right, ${tokens.colorNeutralStroke2} 1px, transparent 1px), linear-gradient(to bottom, ${tokens.colorNeutralStroke2} 1px, transparent 1px)`,
    backgroundSize: "24px 24px",
  },
  caption: {
    display: "flex",
    position: "absolute",
    top: 0,
    right: 0,
    zIndex: 1,
    pointerEvents: "none",
    justifyContent: "end",
    flexWrap: "wrap",
    padding: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground2,
  },
  stage: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    padding: tokens.spacingHorizontalL,
  },
  sheet: {
    width: "min(664px,100%)",
    "@media (min-width:1920px)": { width: "min(1064px,100%)" },
  },
  paper: {
    position: "relative",
    backgroundColor: figurePaper,
    boxShadow: tokens.shadow8,
  },
  svgHost: {
    userSelect: "none",
    "& > svg": {
      display: "block",
      width: "100%",
      height: "auto",
      pointerEvents: "none",
      // Text past the figure edge is drawn: a tight export grows to include it.
      overflow: "visible",
    },
  },
  overlay: { pointerEvents: "none", position: "absolute", inset: 0 },
});
