import type { Node } from "@molcrafts/molplot/semantic";
import { describe, expect, it } from "@rstest/core";
import { pickArtist } from "@/components/workbench/canvas/pickArtist";
import { findArtistPath, markerPoints } from "@/lib/svg-pen";

const panel: Node = {
  id: "figure/0/panel/0",
  role: "panel",
  label: "Axes",
  children: [
    {
      id: "figure/0/panel/0/axis/x",
      role: "axis",
      label: "x axis",
      children: [],
      // The axis label, under the tick labels.
      components: { geometry: { bbox: { x: 0.4, y: 0.92, w: 0.2, h: 0.05 } } },
      editability: {},
    },
    {
      id: "figure/0/panel/0/series/0",
      role: "series",
      label: "Omni",
      children: [],
      // A marker-only series spans the whole plot.
      components: { geometry: { bbox: { x: 0.1, y: 0.1, w: 0.8, h: 0.7 } } },
      editability: {},
    },
  ],
  components: { geometry: { bbox: { x: 0.1, y: 0.1, w: 0.8, h: 0.7 } } },
  editability: {},
};
const root: Node = {
  id: "figure/0",
  role: "figure",
  label: "Figure",
  children: [panel],
  components: { geometry: { bbox: { x: 0, y: 0, w: 1, h: 1 } } },
  editability: {},
};

function host(svg: string): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = svg;
  return element;
}

const page = new DOMRect(0, 0, 1000, 1000);
const markers = `<svg xmlns="http://www.w3.org/2000/svg"><g id="molplot-figure-0-panel-0-series-0"><defs><path id="m1" d="M 0 -3 L 3 0"/></defs><g><use href="#m1" x="300" y="400"/><use href="#m1" x="500" y="200"/></g></g></svg>`;

describe("pickArtist", () => {
  it("selects the axis from a click on its tick labels", () => {
    const hit = pickArtist(
      root,
      host("<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
      page,
      { clientX: 500, clientY: 850 },
      { "figure/0/panel/0/axis/x": [{ x: 0.1, y: 0.81, w: 0.8, h: 0.06 }] },
    );
    expect(hit?.node.id).toBe("figure/0/panel/0/axis/x");
  });

  it("selects a drawn series from a click on one of its error bars", () => {
    const element = host(markers);
    for (const group of element.querySelectorAll("g")) {
      Object.assign(group, {
        getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      });
    }
    const bar = { x: 0.695, y: 0.55, w: 0.01, h: 0.2 };
    const extras = { "figure/0/panel/0/series/0": [bar] };
    const onBar = pickArtist(
      root,
      element,
      page,
      { clientX: 700, clientY: 600 },
      extras,
    );
    expect(onBar?.node.id).toBe("figure/0/panel/0/series/0");
    const beside = pickArtist(
      root,
      element,
      page,
      { clientX: 760, clientY: 600 },
      extras,
    );
    expect(beside?.node.id).toBe("figure/0/panel/0");
  });

  it("selects a bar series only on its bars", () => {
    const bars = {
      "figure/0/panel/0/series/0": [
        { x: 0.2, y: 0.5, w: 0.1, h: 0.3 },
        { x: 0.5, y: 0.3, w: 0.1, h: 0.5 },
      ],
    };
    const svg = host("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    const onBar = pickArtist(
      root,
      svg,
      page,
      { clientX: 550, clientY: 600 },
      bars,
    );
    expect(onBar?.node.id).toBe("figure/0/panel/0/series/0");
    const gap = pickArtist(
      root,
      svg,
      page,
      { clientX: 400, clientY: 700 },
      bars,
    );
    expect(gap?.node.id).toBe("figure/0/panel/0");
  });

  it("does not select a marker-only series from empty plot area", () => {
    const element = host(markers);
    for (const group of element.querySelectorAll("g")) {
      Object.assign(group, {
        getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
      });
    }
    const empty = pickArtist(root, element, page, {
      clientX: 700,
      clientY: 700,
    });
    expect(empty?.node.id).toBe("figure/0/panel/0");
  });
});

describe("marker-only series", () => {
  it("is not mistaken for its <defs> glyph", () => {
    const svg = host(markers).querySelector("svg") as SVGSVGElement;
    expect(findArtistPath(svg, "figure/0/panel/0/series/0")).toBeNull();
  });

  it("reports marker screen positions through the group transform", () => {
    const svg = host(markers).querySelector("svg") as SVGSVGElement;
    for (const group of svg.querySelectorAll("g")) {
      Object.assign(group, {
        getScreenCTM: () => ({ a: 2, b: 0, c: 0, d: 2, e: 10, f: 20 }),
      });
    }
    expect(markerPoints(svg, "figure/0/panel/0/series/0")).toEqual([
      { x: 610, y: 820 },
      { x: 1010, y: 420 },
    ]);
  });

  it("finds the line, not the glyph, of a line with markers", () => {
    const svg = host(
      `<svg xmlns="http://www.w3.org/2000/svg"><g id="molplot-a"><path id="line" d="M 0 0 L 9 9"/><defs><path id="m" d="M 0 0"/></defs></g></svg>`,
    ).querySelector("svg") as SVGSVGElement;
    expect(findArtistPath(svg, "a")?.id).toBe("line");
  });
});
