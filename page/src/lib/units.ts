export const MM_PER_INCH = 25.4;

export function pxToPt(px: number, dpi: number): number {
  return (px * 72) / dpi;
}

export function ptToPx(pt: number, dpi: number): number {
  return (pt * dpi) / 72;
}

export const LINE_STYLES = ["solid", "dashed", "dotted", "dashdot"] as const;
export type LineStyleId = (typeof LINE_STYLES)[number];

export function dashForStyle(style: LineStyleId, dpi: number): number[] {
  // Stored in typographic points to keep the physical pattern independent of DPI.
  const pattern = {
    solid: [],
    dashed: [4.32, 2.88],
    dotted: [1.08, 1.8],
    dashdot: [4.32, 2.16, 1.08, 2.16],
  }[style];
  return pattern.map((length) => ptToPx(length, dpi));
}

export function styleForDash(dash: readonly number[] | undefined): LineStyleId {
  if (!dash || dash.length === 0) return "solid";
  if (dash.length === 4) return "dashdot";
  return dash[0] < dash[1] ? "dotted" : "dashed";
}
