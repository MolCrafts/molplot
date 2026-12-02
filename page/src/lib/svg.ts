import { MM_PER_INCH } from "./units";
/** Matplotlib writes the physical size on the root SVG element in points. */
export function parseFigureSvg(
  markup: string,
  engine: "matplotlib" | "vega" = "matplotlib",
) {
  const svg = new DOMParser().parseFromString(
    markup,
    "image/svg+xml",
  ).documentElement;
  if (svg.localName !== "svg") throw new Error("Invalid figure SVG");
  function millimetres(attribute: "width" | "height") {
    const length = svg.getAttribute(attribute);
    if (engine === "vega") {
      const pixels = Number(length);
      if (!(pixels > 0)) throw new Error(`Invalid Vega SVG ${attribute}`);
      return (pixels * MM_PER_INCH) / 96;
    }
    const points = length?.endsWith("pt") ? Number(length.slice(0, -2)) : NaN;
    if (!Number.isFinite(points) || points <= 0)
      throw new Error(`Invalid SVG figure ${attribute}: ${length}`);
    return (points * MM_PER_INCH) / 72;
  }
  return {
    svg,
    widthMm: millimetres("width"),
    heightMm: millimetres("height"),
  };
}
