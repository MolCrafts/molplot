import type { BBox, Node } from "@molcrafts/molplot/semantic";
import { type PointerEvent, useRef, useState } from "react";
import type { ApplyEdit } from "@/lib/edits";
import { bboxOf, canMove } from "@/lib/scene";
export function useArtistDrag(apply: ApplyEdit) {
  const drag = useRef<{
    id: string;
    box: BBox;
    page: DOMRect;
    x: number;
    y: number;
    next?: BBox;
  } | null>(null);
  const [preview, setPreview] = useState<{ id: string; box: BBox } | null>(
    null,
  );
  function start(node: Node, page: DOMRect, event: PointerEvent<HTMLElement>) {
    const box = bboxOf(node);
    if (!box || !canMove(node)) return;
    drag.current = {
      id: node.id,
      box,
      page,
      x: event.clientX,
      y: event.clientY,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.x,
      dy = event.clientY - current.y;
    if (!current.next && Math.hypot(dx, dy) < 3) return;
    current.next = {
      ...current.box,
      x: current.box.x + dx / current.page.width,
      y: current.box.y + dy / current.page.height,
    };
    setPreview({ id: current.id, box: current.next });
  }
  function finish(event: PointerEvent) {
    const current = drag.current;
    drag.current = null;
    setPreview(null);
    if (event.type === "pointerup" && current?.next)
      void apply({
        type: "set",
        nodeId: current.id,
        component: "geometry",
        property: "bbox",
        value: current.next,
      });
  }
  return { start, move, finish, preview };
}
