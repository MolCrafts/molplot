import type { Node } from "@molcrafts/molplot/semantic";
import type { HostResult } from "@/lib/host";

export const legend: Node = {
  id: "figure/0/legend",
  role: "legend",
  label: "Legend",
  children: [],
  components: { geometry: { bbox: { x: 0.2, y: 0.2, w: 0.3, h: 0.3 } } },
  editability: { geometry: { bbox: "editable" } },
};
export function figure(
  children: readonly Node[] = [legend],
): HostResult & { style: NonNullable<HostResult["style"]> } {
  return {
    requestId: "test",
    revision: 1,
    history: { canUndo: false, canRedo: false },
    figureDpi: { "figure/0": 144 },
    paths: {},
    figureId: "figure",
    style: {
      current: { source: "script", name: "script" },
      sources: [],
      latex: { available: false, hint: null },
      rc: {
        figureWidth: 6.4,
        figureHeight: 4.8,
        dpi: 100.0,
        figureFace: "#ffffff",
        axesFace: "#ffffff",
        axesEdge: "#000000",
        axesLineWidth: 0.8,
        grid: false,
        titleSize: 12.0,
        labelSize: 10.0,
        labelColor: "#000000",
        fontFamily: "sans-serif",
        fontSize: 10.0,
        fontWeight: "normal",
        fontStyle: "normal",
        textColor: "#000000",
        usetex: false,
        lineWidth: 1.5,
        lineStyle: "solid",
        markerSize: 6.0,
        tickSize: 10.0,
        tickDirection: "out",
        tickColor: "#000000",
        gridColor: "#b0b0b0",
        gridStyle: "solid",
        gridWidth: 0.8,
        gridAlpha: 1.0,
        legendSize: 10.0,
        legendFrame: true,
        cmap: "viridis",
        savefigBbox: "standard",
        palette: [
          "#1f77b4",
          "#ff7f0e",
          "#2ca02c",
          "#d62728",
          "#9467bd",
          "#8c564b",
          "#e377c2",
          "#7f7f7f",
          "#bcbd22",
          "#17becf",
        ],
      },
    },
    script: "/tmp/figure.py",
    scene: {
      engineId: "matplotlib",
      root: {
        id: "figure/0",
        role: "figure",
        children,
        components: { geometry: { bbox: { x: 0, y: 0, w: 1, h: 1 } } },
        editability: {},
      },
    },
    view: {
      kind: "svg",
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="720pt" height="360pt" viewBox="0 0 720 360"><g id="molplot-figure-0-legend"><rect x="144" y="72" width="216" height="108"/></g></svg>',
    },
    diagnostics: { traversal: [] },
    datasets: [
      {
        nodeId: "first",
        label: "First",
        columns: [
          { name: "x", values: [1, 1] },
          { name: "y", values: [2, 2] },
        ],
      },
      {
        nodeId: "second",
        label: "Second",
        columns: [
          { name: "x", values: [3] },
          { name: "y", values: [4] },
        ],
      },
    ],
  };
}
