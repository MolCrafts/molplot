import type { Node } from "@molcrafts/molplot/semantic";
import { hitBox } from "@/lib/overlay";
import { bboxOf, findNode, walk } from "@/lib/scene";
import { findArtistPath, hitSvgSeries } from "@/lib/svg-pen";
export function pickArtist(
  root: Node,
  host: HTMLElement,
  page: DOMRect,
  event: { clientX: number; clientY: number },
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
    if (
      node.role === "series" &&
      svg instanceof SVGSVGElement &&
      findArtistPath(svg, node.id)
    ) {
      return [];
    }
    const box = bboxOf(node);
    if (!box) return [];
    return [{ id: node.id, role: node.role, box }];
  });
  const nodeId = svgHit ?? hitBox(p, boxes);
  const node = nodeId && findNode(root, nodeId);
  return node ? { node, point: p } : null;
}
