import {
  makeStyles,
  mergeClasses,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import type { JSX, ReactNode, RefObject } from "react";
import { mmToPx, rulerTicks } from "@/lib/ruler";

const RULER_PX = 24;

export function FigureRulers({
  widthMm,
  heightMm,
  widthPx,
  heightPx,
  cursorXRef,
  cursorYRef,
  children,
}: {
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  cursorXRef: RefObject<HTMLSpanElement | null>;
  cursorYRef: RefObject<HTMLSpanElement | null>;
  children: ReactNode;
}): JSX.Element {
  const styles = useStyles();
  return (
    <div className={styles.rulers}>
      <div />
      <RulerTrack
        lengthMm={widthMm}
        lengthPx={widthPx}
        axis="x"
        cursorRef={cursorXRef}
        className={styles.horizontal}
      />
      <RulerTrack
        lengthMm={heightMm}
        lengthPx={heightPx}
        axis="y"
        cursorRef={cursorYRef}
        className={styles.vertical}
      />
      {children}
    </div>
  );
}

function RulerTrack({
  lengthMm,
  lengthPx,
  axis,
  cursorRef,
  className,
}: {
  lengthMm: number;
  lengthPx: number;
  axis: "x" | "y";
  cursorRef: RefObject<HTMLSpanElement | null>;
  className: string;
}): JSX.Element {
  const styles = useStyles();
  const ticks = rulerTicks(lengthMm, lengthPx);
  const vertical = axis === "y";
  return (
    <div
      data-ruler={axis}
      role="img"
      aria-label={`${vertical ? "Vertical" : "Horizontal"} ruler in millimetres`}
      className={mergeClasses(styles.track, className)}
      style={
        vertical
          ? { width: RULER_PX, height: lengthPx }
          : { width: lengthPx, height: RULER_PX }
      }
    >
      {ticks.map((tick) => {
        const pos = mmToPx(tick.mm, lengthMm, lengthPx);
        const major = tick.major;
        const size = major ? 8 : 4;
        return (
          <span
            key={`${axis}-${tick.mm}`}
            className={styles.tick}
            style={
              vertical
                ? {
                    top: pos,
                    right: 0,
                    width: size,
                    height: 1,
                  }
                : {
                    left: pos,
                    bottom: 0,
                    width: 1,
                    height: size,
                  }
            }
          />
        );
      })}
      {ticks
        .filter((tick) => tick.label)
        .map((tick) => {
          const pos = mmToPx(tick.mm, lengthMm, lengthPx);
          return (
            <span
              key={`${axis}-label-${tick.mm}`}
              className={styles.label}
              style={
                vertical
                  ? {
                      top: pos,
                      left: 8,
                      transform: "translate(-50%, -50%) rotate(-90deg)",
                    }
                  : {
                      left: pos,
                      bottom: 9,
                      transform: "translateX(-50%)",
                    }
              }
            >
              {tick.mm}
            </span>
          );
        })}
      <span
        ref={cursorRef}
        className={styles.cursor}
        hidden
        style={
          vertical
            ? { left: 0, right: 0, height: 1 }
            : { top: 0, bottom: 0, width: 1 }
        }
      />
    </div>
  );
}

const useStyles = makeStyles({
  rulers: {
    display: "grid",
    gridTemplateColumns: `${RULER_PX}px minmax(0,1fr)`,
    gridTemplateRows: `${RULER_PX}px max-content`,
  },
  horizontal: {
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  vertical: {
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  track: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground3,
  },
  tick: {
    position: "absolute",
    backgroundColor: tokens.colorNeutralForeground3,
  },
  label: {
    position: "absolute",
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground2,
  },
  cursor: {
    position: "absolute",
    pointerEvents: "none",
    backgroundColor: tokens.colorCompoundBrandStroke,
  },
});
