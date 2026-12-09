import type { BBox } from "@molcrafts/molplot/semantic";
import type { HostResult } from "./host";

interface Interval {
  left: number;
  right: number;
}

/** Stay beside the click; flip at the edges and prefer clear space among nearby positions. */
export function placeQuickMenu(
  click: { x: number; y: number },
  area: { x?: number; y?: number; w: number; h: number },
  menu: { w: number; h: number },
  keepClear: readonly BBox[] = [],
  inkAt: (top: number, bottom: number) => Interval[] = () => [],
): { x: number; y: number } | null {
  const gap = 10;
  const left = (area.x ?? 0) + gap;
  const top = (area.y ?? 0) + gap;
  const right = (area.x ?? 0) + area.w - menu.w - gap;
  const bottom = (area.y ?? 0) + area.h - menu.h - gap;
  if (right < left || bottom < top) return null;
  // At each label or ruler edge, find the free horizontal intervals for the
  // whole toolbar. The nearest clear position must touch one of those edges,
  // the canvas boundary, or one of the preferred positions beside the click.
  const protectedBoxes = [
    ...keepClear,
    { x: click.x - gap, y: click.y - gap, w: 2 * gap, h: 2 * gap },
  ].sort((a, b) => a.x - b.x);
  const xs = [click.x + gap, click.x - menu.w - gap];
  const ys = [click.y + gap, click.y - menu.h - gap];
  const rows = new Set(
    [
      ...ys,
      top,
      bottom,
      ...protectedBoxes.flatMap((b) => [b.y - menu.h, b.y + b.h]),
    ].map((y) => Math.min(bottom, Math.max(top, y))),
  );
  let best: { x: number; y: number } | null = null;
  let bestDistance = Infinity;
  let bestCoversInk = true;
  for (const y of rows) {
    const blocked = protectedBoxes
      .filter((b) => b.y < y + menu.h && b.y + b.h > y)
      .map((b) => ({ left: b.x, right: b.x + b.w }));
    const findSpace = (intervals: Interval[], coversInk: boolean) => {
      const consider = (start: number, end: number) => {
        if (end < start) return;
        for (const preferred of xs) {
          const x = Math.min(end, Math.max(start, preferred));
          const distance =
            Math.min(...ys.map((py) => (y - py) ** 2)) + (x - preferred) ** 2;
          if ((bestCoversInk && !coversInk) || distance < bestDistance) {
            best = { x, y };
            bestDistance = distance;
            bestCoversInk = coversInk;
          }
        }
      };
      let start = left;
      for (const span of intervals.sort((a, b) => a.left - b.left)) {
        consider(start, Math.min(right, span.left - menu.w));
        start = Math.max(start, span.right);
        if (start > right) break;
      }
      consider(start, right);
    };
    findSpace([...blocked, ...inkAt(y, y + menu.h)], false);
    if (bestCoversInk) findSpace(blocked, true);
  }
  return best;
}

/** Convert the existing chart hit geometry to padded screen-space obstacles. */
export function quickMenuObstacles(
  paths: NonNullable<HostResult["paths"]>,
  boxes: readonly { id: string; role: string; box: BBox }[],
  frame: BBox,
) {
  const result: BBox[] = [];
  const add = (x: number, y: number, w: number, h: number) =>
    result.push({
      x: frame.x + x * frame.w - 4,
      y: frame.y + y * frame.h - 4,
      w: w * frame.w + 8,
      h: h * frame.h + 8,
    });
  for (const { id, role, box } of boxes) {
    if (role === "figure") continue;
    if (role === "panel") {
      add(box.x, box.y, box.w, 0);
      add(box.x, box.y + box.h, box.w, 0);
      add(box.x, box.y, 0, box.h);
      add(box.x + box.w, box.y, 0, box.h);
    } else if (
      role !== "series" ||
      !Object.keys(paths).some(
        (pathId) => pathId === id || pathId.startsWith(`${id}/`),
      )
    )
      add(box.x, box.y, box.w, box.h);
  }
  // Project only the part of each segment in the toolbar's horizontal band.
  // The bounding box of a diagonal would also exclude the empty space beside it.
  const segments = Object.values(paths).flatMap((points) =>
    points.slice(1).map((b, i) => {
      const a = points[i];
      return {
        x: frame.x + a.x * frame.w,
        y: frame.y + a.y * frame.h,
        dx: (b.x - a.x) * frame.w,
        dy: (b.y - a.y) * frame.h,
      };
    }),
  );
  return (top: number, bottom: number): Interval[] => {
    const spans = result
      .filter((b) => b.y < bottom && b.y + b.h > top)
      .map((b) => ({ left: b.x, right: b.x + b.w }));
    for (const { x, y, dx, dy } of segments) {
      if (Math.max(y, y + dy) < top - 4 || Math.min(y, y + dy) > bottom + 4)
        continue;
      const t0 = dy ? (top - 4 - y) / dy : 0;
      const t1 = dy ? (bottom + 4 - y) / dy : 1;
      const a = x + dx * Math.max(0, Math.min(t0, t1));
      const b = x + dx * Math.min(1, Math.max(t0, t1));
      spans.push({ left: Math.min(a, b) - 4, right: Math.max(a, b) + 4 });
    }
    return spans;
  };
}
