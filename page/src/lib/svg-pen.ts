import { figurePaper, paperSelection } from "@/lib/figure-colors";
import { SELECTION } from "@/lib/selection";

/** SVG id for a Scene node. Must match Python `artist_gid`. */
export function artistGid(nodeId: string): string {
  return `molplot-${nodeId.replaceAll("/", "-")}`;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const PEN_ID = "molplot-pen";
const MAX_ANCHORS = 16;

export function findArtistPath(
  svg: SVGSVGElement,
  nodeId: string,
): SVGPathElement | null {
  const gid = artistGid(nodeId);
  const el = svg.querySelector(`#${CSS.escape(gid)}`);
  if (!el) return null;
  if (el instanceof SVGPathElement) return el;
  // Marker glyphs live in <defs> and are drawn by <use>; they are not the line.
  for (const path of el.querySelectorAll("path")) {
    if (path instanceof SVGPathElement && !path.closest("defs")) return path;
  }
  return null;
}

/** Matrix part of a screen CTM. */
interface Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/** Screen positions of a series' drawn markers (`<use>` of a <defs> glyph). */
export function markerPoints(
  svg: SVGSVGElement,
  nodeId: string,
): { x: number; y: number }[] {
  const el = svg.querySelector(`#${CSS.escape(artistGid(nodeId))}`);
  if (!el) return [];
  const out: { x: number; y: number }[] = [];
  for (const use of el.querySelectorAll("use")) {
    const parent = use.parentNode;
    const ctm: Matrix | null =
      parent instanceof SVGGraphicsElement ? parent.getScreenCTM() : null;
    if (!ctm) continue;
    const x = Number(use.getAttribute("x") ?? 0);
    const y = Number(use.getAttribute("y") ?? 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({
      x: ctm.a * x + ctm.c * y + ctm.e,
      y: ctm.b * x + ctm.d * y + ctm.f,
    });
  }
  return out;
}

/** Marker hit radius in screen pixels. */
const MARKER_SLOP = 10;

/** Vertex list from matplotlib Line2D path data (`M x y L x y …`). */
export function pathVertices(d: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const token =
    /[ML]\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/gi;
  for (const match of d.matchAll(token)) {
    const x = Number(match[1]);
    const y = Number(match[2]);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
  }
  return out;
}

export function sampleAnchors(
  vertices: readonly { x: number; y: number }[],
): { x: number; y: number }[] {
  const max = MAX_ANCHORS;
  if (vertices.length <= max) return [...vertices];
  const out: { x: number; y: number }[] = [];
  const last = vertices.length - 1;
  for (let i = 0; i < max; i += 1) {
    const index = i === max - 1 ? last : Math.round((i * last) / (max - 1));
    const point = vertices[index];
    if (point) out.push(point);
  }
  return out;
}

function clientToLocal(
  el: SVGGraphicsElement,
  clientX: number,
  clientY: number,
): DOMPoint | null {
  const svg = el.ownerSVGElement;
  const ctm = el.getScreenCTM();
  if (!svg || !ctm) return null;
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(ctm.inverse());
}

export function hitSvgSeries(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
  nodeIds: readonly string[],
): string | null {
  for (let i = nodeIds.length - 1; i >= 0; i -= 1) {
    const nodeId = nodeIds[i];
    if (
      markerPoints(svg, nodeId).some(
        (point) =>
          Math.hypot(point.x - clientX, point.y - clientY) <= MARKER_SLOP,
      )
    ) {
      return nodeId;
    }
    const path = findArtistPath(svg, nodeId);
    if (!path) continue;
    const ctm = path.getScreenCTM();
    const scale = ctm ? Math.hypot(ctm.a, ctm.b) || 1 : 1;
    const slop = 20 / scale;
    const probe = path.cloneNode(true) as SVGPathElement;
    // Matplotlib writes the line width in `style`, which wins over attributes.
    probe.removeAttribute("style");
    probe.setAttribute("fill", "none");
    probe.setAttribute("stroke", "currentColor");
    probe.setAttribute("stroke-width", String(slop));
    probe.setAttribute("stroke-linecap", "round");
    probe.setAttribute("stroke-linejoin", "round");
    probe.removeAttribute("clip-path");
    path.parentNode?.appendChild(probe);
    const local = clientToLocal(probe, clientX, clientY);
    const hit = Boolean(local && probe.isPointInStroke(local));
    probe.remove();
    if (hit) return nodeId;
  }
  return null;
}

export function clearPenSelection(svg: SVGSVGElement): void {
  svg.querySelector(`#${PEN_ID}`)?.remove();
}

const DATUM_ID = "molplot-datum";

export function clearDatumHighlight(svg: SVGSVGElement): void {
  svg.querySelector(`#${DATUM_ID}`)?.remove();
}

/** Mark a figure-fraction point of a series, clipped like the series itself. */
export function paintDatumHighlight(
  svg: SVGSVGElement,
  nodeId: string,
  point: { x: number; y: number },
): void {
  const { x, y, width, height } = svg.viewBox.baseVal;
  const artist = svg.querySelector(`#${CSS.escape(artistGid(nodeId))}`);
  const clipped = artist?.hasAttribute("clip-path")
    ? artist
    : artist?.querySelector("[clip-path]");
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("id", DATUM_ID);
  group.setAttribute("pointer-events", "none");
  const clip = clipped?.getAttribute("clip-path");
  if (clip) group.setAttribute("clip-path", clip);
  group.appendChild(
    square(
      x + point.x * width,
      y + point.y * height,
      SELECTION.datum,
      paperSelection,
      figurePaper,
    ),
  );
  svg.append(group);
}

function square(
  x: number,
  y: number,
  size: number,
  fill: string,
  stroke: string,
): SVGRectElement {
  const node = document.createElementNS(SVG_NS, "rect");
  node.setAttribute("x", String(x - size / 2));
  node.setAttribute("y", String(y - size / 2));
  node.setAttribute("width", String(size));
  node.setAttribute("height", String(size));
  node.setAttribute("fill", fill);
  node.setAttribute("stroke", stroke);
  node.setAttribute("stroke-width", "1.25");
  node.setAttribute("vector-effect", "non-scaling-stroke");
  return node;
}

/**
 * Hairline overlay along the path centreline. Ignores the original stroke
 * width so a thick series still gets a 1px pen. Drawn on top of the artist.
 */
export function paintPenSelection(path: SVGPathElement): void {
  const d = path.getAttribute("d");
  const parent = path.parentNode;
  if (!d || !parent) return;
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("id", PEN_ID);
  group.setAttribute("pointer-events", "none");
  const clip = path.getAttribute("clip-path");
  if (clip) group.setAttribute("clip-path", clip);

  const hairline = (stroke: string, widthPx: number): SVGPathElement => {
    const node = document.createElementNS(SVG_NS, "path");
    node.setAttribute("d", d);
    node.setAttribute("fill", "none");
    node.setAttribute("stroke", stroke);
    node.setAttribute("stroke-width", String(widthPx));
    node.setAttribute("stroke-linecap", "round");
    node.setAttribute("stroke-linejoin", "round");
    node.setAttribute("vector-effect", "non-scaling-stroke");
    return node;
  };

  group.append(
    hairline(figurePaper, SELECTION.haloWidth),
    hairline(paperSelection, SELECTION.hairline),
  );
  for (const point of sampleAnchors(pathVertices(d))) {
    group.appendChild(
      square(point.x, point.y, SELECTION.vertex, figurePaper, paperSelection),
    );
  }
  parent.insertBefore(group, path.nextSibling);
}
