import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "@rstest/core";
import { parse } from "vega";
import { compile, type TopLevelSpec } from "vega-lite";
import {
  annotateSpec,
  intervalSpec,
  lineSpec,
  panelsSpec,
  scatterSpec,
} from "../src/specs";
import { resolveTheme } from "../src/theme";

const theme = resolveTheme("light");
const line = lineSpec(
  {
    series: [
      {
        id: "A",
        initialPoints: [
          { x: 1, y: 3 },
          { x: 2, y: 5 },
        ],
        band: { sd: [1, 2] },
        xerr: [1, 1],
      },
      {
        id: "B",
        initialPoints: [
          { x: 1, y: 2 },
          { x: 2, y: 4 },
        ],
        band: { lower: [0, 1], upper: [3, 6] },
        yerr: [1, 2],
      },
    ],
  },
  theme,
);
const scatter = scatterSpec(
  {
    points: [
      { x: 1, y: 3 },
      { x: 2, y: 5 },
    ],
    xAxis: {},
    yAxis: {},
    xerr: { lower: [0, 1], upper: [3, 4] },
    yerr: [1, 2],
  },
  theme,
);
const dots = intervalSpec(
  {
    categories: ["C", "A"],
    series: [
      { id: "A", values: [1, 2], xerr: [1, 2] },
      { id: "B", values: [-3, 4], xerr: [1, 1] },
    ],
    labels: true,
  },
  theme,
);
const marked = annotateSpec(line, [
  { type: "span", axis: "x", at: 1, end: 2 },
  { type: "rule", axis: "y", at: 0, label: "zero" },
  { type: "text", x: 1, y: 3, label: "here" },
  { type: "bracket", x: 2, y: 3, x2: 2, y2: 5, label: "two" },
]);
const panels = panelsSpec(
  [
    { spec: marked, title: "Left", ratio: 2 },
    { spec: dots, title: "Right" },
  ],
  { title: "Test", subtitle: "Both", caption: "Units" },
);
const fixture = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "../../tests/fixtures/research.json",
    ),
    "utf8",
  ),
);
for (const [name, spec] of Object.entries({
  line,
  scatter,
  dots,
  marked,
  panels,
})) {
  it(`${name} matches Python and compiles to a valid Vega runtime`, () => {
    expect(JSON.parse(JSON.stringify(spec))).toEqual(fixture[name]);
    expect(parse(compile(spec as TopLevelSpec).spec)).toBeDefined();
  });
}
