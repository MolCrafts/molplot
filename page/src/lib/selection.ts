import type { BBox, Node, Role } from "@molcrafts/molplot/semantic";

/** Screen-space geometry for selection chrome. */
export const SELECTION = {
  /** Screen-size transform handle (px). */
  handlePx: 7,
  /** SVG user-unit vertex handle. */
  vertex: 5,
  /** SVG user-unit selected datum. */
  datum: 8,
  hairline: 1,
  haloWidth: 2,
} as const;

type ChromeKind =
  | "figure"
  | "panel"
  | "axis-x"
  | "axis-y"
  | "box"
  | "path"
  | "none";

/** Which canvas chrome a Scene role uses. */
export function chromeKind(node: Node): ChromeKind {
  const role: Role = node.role;
  if (role === "figure") return "figure";
  if (role === "panel") return "panel";
  if (role === "series") return "path";
  if (role === "axis") return axisWhich(node) === "y" ? "axis-y" : "axis-x";
  if (
    role === "legend" ||
    role === "title" ||
    role === "annotation" ||
    role === "colorbar"
  ) {
    return "box";
  }
  return "none";
}

export function axisWhich(node: Node): "x" | "y" {
  if (node.id.endsWith("/axis/y")) {
    return "y";
  }
  return "x";
}

/**
 * Origin-style axis strip along the panel edge, figure-fraction.
 * Thickness is measured in figure-fraction coordinates.
 */
export function axisStrip(panel: BBox, which: "x" | "y"): BBox {
  const thickness = 0.012;
  if (which === "x") {
    return {
      x: panel.x,
      y: panel.y + panel.h - thickness,
      w: panel.w,
      h: thickness,
    };
  }
  return {
    x: panel.x,
    y: panel.y,
    w: thickness,
    h: panel.h,
  };
}
