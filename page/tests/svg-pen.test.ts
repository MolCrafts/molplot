import { afterEach, describe, expect, it, rs } from "@rstest/core";
import {
  artistGid,
  hitSvgSeries,
  paintDatumHighlight,
  pathVertices,
  sampleAnchors,
} from "@/lib/svg-pen";

describe("artistGid", () => {
  it("mirrors the Python SVG id", () => {
    expect(artistGid("figure/0/panel/0/series/0")).toBe(
      "molplot-figure-0-panel-0-series-0",
    );
  });
});

describe("pathVertices", () => {
  it("reads matplotlib M/L path data", () => {
    const d = `M 39.223636 153.9 
L 125.46 27.9 
L 211.696364 90.9 
`;
    expect(pathVertices(d)).toEqual([
      { x: 39.223636, y: 153.9 },
      { x: 125.46, y: 27.9 },
      { x: 211.696364, y: 90.9 },
    ]);
  });
});

function parse(markup: string): SVGSVGElement {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return host.querySelector("svg") as SVGSVGElement;
}

describe("datum highlight", () => {
  it("marks the row's place on the figure, clipped like its series", () => {
    const svg = parse(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><g id="molplot-s"><path d="M 0 0 L 1 1" clip-path="url(#axes)"/></g></svg>',
    );
    paintDatumHighlight(svg, "s", { x: 0.75, y: 0.25 });
    const group = svg.querySelector("#molplot-datum");
    const mark = group?.querySelector("rect");
    const centre = (from: string, size: string) =>
      Number(mark?.getAttribute(from)) + Number(mark?.getAttribute(size)) / 2;
    expect([centre("x", "width"), centre("y", "height")]).toEqual([300, 50]);
    expect(group?.getAttribute("clip-path")).toBe("url(#axes)");
  });
});

describe("hitSvgSeries", () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it("tests a widened stroke, not the line width in matplotlib's style", () => {
    const svg = parse(
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="molplot-s"><path d="M 0 0 L 100 0" style="fill: none; stroke-width: 1.5"/></g></svg>',
    );
    rs.spyOn(svg, "createSVGPoint").mockReturnValue({
      matrixTransform: () => ({ x: 50, y: 8 }),
    } as never);
    rs.spyOn(SVGPathElement.prototype, "getScreenCTM").mockReturnValue({
      a: 1,
      b: 0,
      inverse: () => ({}),
    } as never);
    // As in a browser, the style wins over the presentation attribute.
    rs.spyOn(SVGPathElement.prototype, "isPointInStroke").mockImplementation(
      function (this: SVGPathElement, point) {
        const width =
          this.style.strokeWidth || this.getAttribute("stroke-width") || "0";
        return Math.abs(point?.y ?? 0) <= Number.parseFloat(width) / 2;
      },
    );
    expect(hitSvgSeries(svg, 50, 8, ["s"])).toBe("s");
  });
});

describe("series selection vertices", () => {
  it("uses sampled anchors so a dense path still gets Origin-style squares", () => {
    const d = Array.from({ length: 40 }, (_, i) =>
      i === 0 ? `M ${i} 0` : `L ${i} 0`,
    ).join(" ");
    const verts = pathVertices(d);
    expect(sampleAnchors(verts)).toHaveLength(16);
    expect(sampleAnchors(verts)[0]).toEqual(verts[0]);
    expect(sampleAnchors(verts).at(-1)).toEqual(verts.at(-1));
  });
});

describe("sampleAnchors", () => {
  it("keeps short polylines intact", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 0 },
    ];
    expect(sampleAnchors(points)).toEqual(points);
  });

  it("keeps endpoints when thinning", () => {
    const points = Array.from({ length: 21 }, (_, i) => ({ x: i, y: 0 }));
    const sampled = sampleAnchors(points);
    expect(sampled[0]).toEqual({ x: 0, y: 0 });
    expect(sampled[sampled.length - 1]).toEqual({ x: 20, y: 0 });
    expect(sampled).toHaveLength(16);
  });
});
