export type {
  FigureMode,
  VegaFigureResult,
  VegaFigureSession,
} from "./figure_session";

// Chart classes (imperative, framework-agnostic) ---------------------------

export type {
  BarChartConfig,
  BarClickEvent,
  BarMode,
  BarPoint,
  BarSeriesConfig,
} from "./bar_chart";
export { BarChart } from "./bar_chart";
// Web Component — register `<molplot-chart>` in the browser.
export { defineMolplotChart, parseSpec } from "./element";
export type {
  GanttChartConfig,
  GanttClickEvent,
  GanttTask,
} from "./gantt_chart";
export { GanttChart } from "./gantt_chart";
export { LineChart } from "./line_chart";
export {
  DEFAULT_PRESET,
  getPreset,
  PRESETS,
  type Preset,
  type PresetMode,
  type PresetName,
  presetNames,
} from "./preset";
export type { RawChartConfig } from "./raw_chart";
export { RawChart } from "./raw_chart";
export { ScatterChart } from "./scatter_chart";
// Vega-Lite spec builders -------------------------------------------------
export {
  type Annotation,
  annotateSpec,
  barSpec,
  ganttSpec,
  type IntervalConfig,
  intervalSpec,
  lineSpec,
  type Panel,
  panelsSpec,
  type SpecSize,
  scatterSpec,
  type VegaLiteSpec,
  VL_SCHEMA,
} from "./specs";
// Theme + unified preset ----------------------------------------------------
export {
  CHART_DEFAULT_COLOR,
  CHART_PALETTE,
  CHART_SERIF_STACK,
  type ChartTheme,
  fontScaleForHost,
  fontScaleForWidth,
  type HostStyle,
  MOLPLOT_DESIGN_WIDTH,
  readHostStyle,
  resolveTheme,
  vegaConfig,
} from "./theme";
// Shared config / event types ----------------------------------------------
export type {
  AxisConfig,
  Bounds,
  LegendConfig,
  LineChartClickEvent,
  LineChartConfig,
  LineSeriesConfig,
  ScatterChartConfig,
  ScatterClickEvent,
  ScatterMarkerConfig,
  ScatterPoint,
  SeriesPoint,
  ThemeMode,
  Uncertainty,
} from "./types";
