import type { BBox, Node } from "@molcrafts/molplot/semantic";
import { hitBox } from "@/lib/overlay";
import { bboxOf, findNode, walk } from "@/lib/scene";
import { findArtistPath, hitSvgSeries, markerPoints } from "@/lib/svg-pen";
export function pickArtist(
  root: Node,
  host: HTMLElement,
  page: DOMRect,
  event: { clientX: number; clientY: number },
  extraBoxes: Record<string, BBox[]> = {},
) {
  if (
    event.clientX < page.left ||
    event.clientX > page.right ||
    event.clientY < page.top ||
    event.clientY > page.bottom
  ) {
    return null;
  }
  const p = {
    x: (event.clientX - page.left) / page.width,
    y: (event.clientY - page.top) / page.height,
  };
  const seriesIds = walk(root)
    .filter((node) => node.role === "series")
    .map((node) => node.id);
  const svg = host.querySelector("svg");
  const svgHit =
    svg instanceof SVGSVGElement
      ? hitSvgSeries(svg, event.clientX, event.clientY, seriesIds)
      : null;
  const boxes = walk(root).flatMap((node) => {
    const extra = (extraBoxes[node.id] ?? []).map((box) => ({
      id: node.id,
      role: node.role,
      box,
    }));
    // A drawn series is hit on its stroke or markers, and a series with its own
    // boxes (each bar) on those boxes, not on its data extent.
    if (
      node.role === "series" &&
      (extra.length > 0 ||
        (svg instanceof SVGSVGElement &&
          (findArtistPath(svg, node.id) || markerPoints(svg, node.id).length)))
    ) {
      return extra;
    }
    const box = bboxOf(node);
    if (!box) return extra;
    return [{ id: node.id, role: node.role, box }, ...extra];
  });
  const nodeId = svgHit ?? hitBox(p, boxes);
  const node = nodeId && findNode(root, nodeId);
  return node ? { node, point: p } : null;
}
