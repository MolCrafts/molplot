import type { BBox } from "@molcrafts/molplot/semantic";

/** Keep a selection chrome on the paper when the real bbox leaves [0, 1]. */
export function clampBox(box: BBox): { box: BBox; clipped: boolean } {
  const minSpan = 0.02;
  const x2 = box.x + box.w;
  const y2 = box.y + box.h;
  const visX = Math.max(0, box.x);
  const visY = Math.max(0, box.y);
  const visX2 = Math.min(1, x2);
  const visY2 = Math.min(1, y2);
  if (visX2 > visX && visY2 > visY) {
    const clipped = visX > box.x || visY > box.y || visX2 < x2 || visY2 < y2;
    if (!clipped) return { box, clipped: false };
    return {
      box: { x: visX, y: visY, w: visX2 - visX, h: visY2 - visY },
      clipped: true,
    };
  }
  let x = visX;
  let y = visY;
  if (x2 <= 0) x = 0;
  else if (box.x >= 1) x = 1 - minSpan;
  if (y2 <= 0) y = 0;
  else if (box.y >= 1) y = 1 - minSpan;
  return { box: { x, y, w: minSpan, h: minSpan }, clipped: true };
}

interface BoxHit {
  id: string;
  role: string;
  box: BBox;
}

function contains(box: BBox, p: { x: number; y: number }): boolean {
  return (
    p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h
  );
}

function roleRank(role: string): number {
  if (role === "figure") return 3;
  if (role === "panel") return 2;
  return 1;
}

/** Choose the smallest artist box before its enclosing panel and figure. */
export function hitBox(
  p: { x: number; y: number },
  boxes: readonly BoxHit[],
): string | null {
  const containing = boxes.filter((item) => contains(item.box, p));
  containing.sort((a, b) => {
    const rank = roleRank(a.role) - roleRank(b.role);
    if (rank !== 0) return rank;
    return a.box.w * a.box.h - b.box.w * b.box.h;
  });
  return containing[0]?.id ?? null;
}
