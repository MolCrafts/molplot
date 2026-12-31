// The TS half of the spec parity check. python/tests/test_spec_parity.py builds
// the same cases and both compare against tests/fixtures/specs.json.
// MOLPLOT_WRITE_FIXTURES=1 rewrites the fixture from this side.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "@rstest/core";
import { parse } from "vega";
import { compile, type TopLevelSpec } from "vega-lite";
import {
  annotateSpec,
  barSpec,
  ganttSpec,
  intervalSpec,
  lineSpec,
  panelsSpec,
  scatterSpec,
  type VegaLiteSpec,
} from "../src/specs";
import { resolveTheme, vegaConfig } from "../src/theme";

const FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../tests/fixtures/specs.json",
);
const PAPER = "molplot-paper";
const pts = (xs: number[], ys: number[]) => xs.map((x, i) => ({ x, y: ys[i] }));
const bars = (cats: string[], values: number[]) =>
  values.map((y, i) => ({ x: cats[i], y }));
const cats = ["Cu", "Ag", "Au"];

function cases(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  out.line_axes_options = lineSpec(
    {
      series: [
        {
          id: "A",
          width: 3,
          opacity: 0.5,
          mode: "lines+markers",
          initialPoints: pts([1, 10, 100], [2, 3, 5]),
        },
        { id: "B", color: "#ff0000", initialPoints: pts([1, 10], [1, 2]) },
      ],
      xAxis: { label: "t", type: "log", tickformat: ".1e", nticks: 4 },
      yAxis: { label: "E", range: [0, 6], rangemode: "tozero" },
      showLegend: true,
    },
    resolveTheme("dark", PAPER),
    { width: 360, height: 240 },
  );
  out.line_band_legend = lineSpec(
    {
      series: [
        {
          id: "A",
          initialPoints: pts([1, 2, 3], [3, 5, 4]),
          band: { sd: [1, 1, 2] },
          xerr: { sd: [0.1, 0.2, 0.1] },
        },
        {
          id: "B",
          initialPoints: pts([1, 2, 3], [1, 2, 2]),
          yerr: [0.5, 0.5, 1],
        },
      ],
      showLegend: true,
    },
    resolveTheme("light"),
  );
  out.scatter_axes_options = scatterSpec(
    {
      points: pts([1, 10, 100], [3, 1, 2]),
      xAxis: { label: "x", type: "log", tickformat: "~s", nticks: 3 },
      yAxis: { label: "y", range: [0, 4], rangemode: "nonnegative" },
      marker: { size: 0, color: "#123456" },
    },
    resolveTheme("light", PAPER),
  );
  out.scatter_colorscale_err = scatterSpec(
    {
      points: pts([1, 2, 3], [3, 1, 2]),
      xAxis: {},
      yAxis: {},
      marker: { color: [1, 2, 3], colorscale: "viridis", showscale: true },
      xerr: { sd: [0.1, 0.1, 0.2] },
      yerr: { lower: [2, 0, 1], upper: [4, 2, 3] },
    },
    resolveTheme("dark"),
  );
  const ab = [
    { id: "A", points: bars(cats, [1, 2, 3]) },
    { id: "B", label: "bee", color: "#00ff00", points: bars(cats, [3, -1, 1]) },
  ];
  out.bar_group = barSpec(
    { series: ab, showLegend: true },
    resolveTheme("light"),
  );
  out.bar_stack_line = barSpec(
    {
      series: [...ab, { id: "T", type: "line", points: bars(cats, [0, 0, 0]) }],
      mode: "stack",
      xAxis: { label: "metal" },
      yAxis: { label: "E", tickformat: ".2f", nticks: 5 },
    },
    resolveTheme("dark", PAPER),
  );
  out.bar_overlay_h_log = barSpec(
    {
      series: ab.slice(0, 1),
      mode: "overlay",
      orientation: "h",
      bargap: 0.4,
      xAxis: { label: "E", type: "log" },
      yAxis: { label: "metal" },
    },
    resolveTheme("light"),
  );
  out.bar_ragged_text = barSpec(
    {
      series: [
        {
          id: "A",
          points: [
            { x: "Cu", y: 1, text: "one", customdata: { k: 1 } },
            { x: "Ag", y: 2 },
          ],
        },
        { id: "B", points: bars(cats, [1, 1, 1]) },
        { id: "L", type: "line", points: [{ x: "Cu", y: 2, customdata: "c" }] },
      ],
      yAxis: { range: [0, 5] },
    },
    resolveTheme("light"),
  );
  const tasks = [
    {
      id: "t1",
      label: "job1",
      start: "2024-01-01T00:00:00Z",
      end: "2024-01-02T00:00:00Z",
      statusGroup: "done",
    },
    {
      id: "t2",
      label: "job2",
      start: 1704067200000,
      end: 1704153600000,
      statusGroup: "run",
      customdata: { a: 1 },
    },
    {
      id: "t3",
      label: "job1",
      start: new Date(Date.UTC(2024, 0, 3, 6, 30)),
      end: new Date(Date.UTC(2024, 0, 4, 12, 0, 0, 250)),
      statusGroup: "queued",
    },
  ];
  out.gantt_times = ganttSpec(
    {
      tasks,
      statusColors: { done: "#00aa00", run: "#0000aa" },
      statusLabels: { done: "Done" },
      statusOpacity: { queued: 0.4 },
      statusOrder: ["run", "done"],
      xAxis: { label: "time", tickformat: "%b %d", nticks: 4 },
    },
    resolveTheme("dark", PAPER),
  );
  out.interval_log = intervalSpec(
    {
      categories: ["C", "A"],
      series: [
        { id: "A", values: [1, 20], xerr: [0.5, 5] },
        { id: "B", values: [3, 40], xerr: { sd: [1, 1] } },
      ],
      labels: true,
      xAxis: { label: "k", type: "log", tickformat: "~g", nticks: 3 },
      yAxis: { label: "case" },
    },
    resolveTheme("light", PAPER),
  );
  out.ann_bar = annotateSpec(out.bar_group as VegaLiteSpec, [
    { type: "span", axis: "x", at: "Ag", end: "Au" },
    { type: "rule", axis: "y", at: 2, label: "two" },
    { type: "bracket", x: "Cu", y: 3, x2: "Au", y2: 3, label: "pair" },
  ]);
  out.ann_gantt = annotateSpec(out.gantt_times as VegaLiteSpec, [
    { type: "rule", axis: "x", at: "2024-01-02T00:00:00.000Z", label: "now" },
    { type: "span", axis: "y", at: "job1", end: "job1" },
  ]);
  out.ann_interval = annotateSpec(out.interval_log as VegaLiteSpec, [
    { type: "rule", axis: "x", at: 10 },
    { type: "text", x: 2, y: "C", label: "here" },
  ]);
  const panels = [
    { spec: out.line_band_legend as VegaLiteSpec, title: "L", ratio: 1.5 },
    { spec: out.bar_stack_line as VegaLiteSpec, title: "B" },
    { spec: out.gantt_times as VegaLiteSpec, title: "G" },
  ];
  out.panels_column = panelsSpec(panels, {
    layout: "column",
    title: "T",
    width: 200,
  });
  out.panels_grid = panelsSpec(panels, {
    layout: "grid",
    columns: 2,
    subtitle: "sub",
    caption: "cap",
  });
  for (const preset of ["molplot", PAPER])
    for (const mode of ["light", "dark"] as const)
      out[`config_${preset}_${mode}`] = vegaConfig(resolveTheme(mode, preset));
  out.config_scaled = vegaConfig(resolveTheme("light"), 1.35);
  return JSON.parse(JSON.stringify(out));
}

const built = cases();
if (process.env.MOLPLOT_WRITE_FIXTURES)
  writeFileSync(FIXTURE, `${JSON.stringify(built, null, 2)}\n`);
const fixture = JSON.parse(readFileSync(FIXTURE, "utf8"));

it("covers the same cases as the fixture", () => {
  expect(Object.keys(built).sort()).toEqual(Object.keys(fixture).sort());
});

for (const [name, spec] of Object.entries(built)) {
  it(`${name} matches Python`, () => {
    expect(spec).toEqual(fixture[name]);
    if (!name.startsWith("config_"))
      expect(parse(compile(spec as TopLevelSpec).spec)).toBeDefined();
  });
}

it("rejects an unknown annotation like Python", () => {
  expect(() =>
    annotateSpec(built.bar_group as VegaLiteSpec, [{ type: "arrow" } as never]),
  ).toThrow("Unknown annotation");
});
