import type { BarChartConfig, BarSeriesConfig } from "./bar_chart";
import { unknownStatusMark } from "./figure_paint";
import type { GanttChartConfig } from "./gantt_chart";
import { type ChartTheme, vegaConfig } from "./theme";
import type {
  AxisConfig,
  Bounds,
  LineChartConfig,
  ScatterChartConfig,
  Uncertainty,
} from "./types";

/**
 * A Vega-Lite top-level spec. Loosely typed on purpose — the object *is* the
 * portable intermediate language, produced identically here (TypeScript) and
 * by the Python package, then rendered either by vega-embed (web) or by the
 * matplotlib translator (paper). Keep these builders pure and free of DOM /
 * engine references so they stay node-testable and reusable on both sides.
 */
export type VegaLiteSpec = Record<string, unknown>;

export const VL_SCHEMA = "https://vega.github.io/schema/vega-lite/v6.json";

export interface SpecSize {
  width?: number | "container";
  height?: number | "container";
}

/** Continuous channels that can carry a scale binding. */
export type ZoomChannel = "x" | "y";

/** One scale-bound interval selection per zoomable axis. */
export const ZOOM_PARAM = { x: "zoomX", y: "zoomY" } as const;

/**
 * Flags `VegaChart` stamps on a wheel event to say which axis gutter the
 * pointer is over.
 *
 * A Vega event filter is compiled without the signal scope object, so it can
 * call the geometry functions (`x()`, `y()`) but throws `ReferenceError: _ is
 * not defined` the moment it reads a signal. That rules out the expression the
 * region test wants — `y() > height` — because `height` is a signal. Hence the
 * test happens where the geometry is knowable and arrives here as a boolean.
 */
export const ZOOM_EVENT_FLAG = {
  x: "molplotZoomX",
  y: "molplotZoomY",
} as const;

/** A scale-bound interval selection, one per zoomable axis. */
export interface ZoomParam {
  name: string;
  bind: "scales";
  select: { type: "interval"; encodings: ZoomChannel[]; zoom: string };
}

/**
 * The zoom params a builder attached, wherever it legally placed them: top
 * level for a unit spec, on one layer for a layered one. Empty for a spec that
 * never went through a builder (`RawChart`).
 */
export function zoomParamsOf(spec: VegaLiteSpec): ZoomParam[] {
  const layers = spec.layer as { params?: unknown[] }[] | undefined;
  const params =
    (spec.params as unknown[] | undefined) ??
    layers?.find((l) => l.params)?.params ??
    [];
  // Other params (a legend selection) share the list; only scale bindings zoom.
  return params.filter(
    (param): param is ZoomParam =>
      typeof param === "object" &&
      param !== null &&
      (param as { bind?: unknown }).bind === "scales" &&
      Array.isArray(
        (param as { select?: { encodings?: unknown } }).select?.encodings,
      ),
  );
}

/**
 * Pan/zoom, one param per continuous axis: drag pans, wheel over an axis
 * gutter zooms that axis alone, Shift+wheel zooms every bound axis, double
 * click resets.
 *
 * The `view:` source matters. Vega-Lite's default for a scale binding is
 * `scope` — the plot group — but axes render with `pointer-events: none`, so a
 * wheel over an axis falls through to the SVG root and never enters that
 * group. `view:` listens on the chart's own element instead, which both catches
 * the axis wheel and keeps sibling charts on the page from reacting to it.
 *
 * `|| event.shiftKey` keeps the spec self-sufficient: Shift+wheel zooms even
 * when nobody is stamping the event (a raw `vegaEmbed` of this spec, the docs).
 *
 * `bind: "scales"` attaches a `domainRaw` signal that outranks the computed
 * domain, so `zero` / `nice` / an explicit `domain` still choose the *initial*
 * view and the interaction owns the view from then on.
 *
 * Pass only continuous channels; binding a band scale warns "Scale bindings are
 * currently only supported for scales with unbinned, continuous domains."
 *
 * Inert outside the browser: the matplotlib translator and vl-convert both
 * ignore `params` and render the initial view.
 */
export function interactionParams(channels: ZoomChannel[]): ZoomParam[] {
  return channels.map((channel) => ({
    name: ZOOM_PARAM[channel],
    select: {
      type: "interval",
      encodings: [channel],
      zoom: `view:wheel![event.${ZOOM_EVENT_FLAG[channel]} || event.shiftKey]`,
    },
    bind: "scales",
  }));
}

/** Strip undefined so specs compare cleanly in tests and serialize small. */
function clean<T extends Record<string, unknown>>(obj: T): T {
  for (const k of Object.keys(obj)) {
    if (obj[k] === undefined) delete obj[k];
  }
  return obj;
}

function axisDef(cfg: AxisConfig | undefined): Record<string, unknown> {
  return clean({
    title: cfg?.label ?? null,
    format: cfg?.tickformat,
    tickCount: cfg?.nticks,
    grid: true,
  });
}

function scaleDef(cfg: AxisConfig | undefined): Record<string, unknown> {
  const zero = cfg?.rangemode === "tozero" || cfg?.rangemode === "nonnegative";
  return clean({
    type: cfg?.type === "log" ? "log" : "linear",
    domain: cfg?.range,
    zero,
    nice: !cfg?.range,
  });
}

function size(spec: SpecSize | undefined): {
  width: number | "container";
  height: number | "container";
} {
  return { width: spec?.width ?? "container", height: spec?.height ?? 300 };
}

/** LINE — one path per series, per-series width/opacity via nominal scales. */
export function lineSpec(
  config: LineChartConfig,
  theme: ChartTheme,
  spec?: SpecSize,
): VegaLiteSpec {
  const keys: string[] = [];
  const colors: string[] = [];
  const widths: number[] = [];
  const opacities: number[] = [];
  const markerKeys: string[] = [];
  config.series.forEach((s, i) => {
    const key = s.label ?? s.id;
    if (keys.includes(key)) return;
    keys.push(key);
    colors.push(s.color ?? theme.palette[i % theme.palette.length]);
    widths.push(s.width ?? theme.geometry.lineWidth);
    opacities.push(s.opacity ?? 1);
    if ((s.mode ?? "lines") === "lines+markers") markerKeys.push(key);
  });

  const { width, height } = size(spec);
  const colorEnc: Row = {
    field: "key",
    type: "nominal",
    scale: { domain: keys, range: colors },
    legend: config.showLegend ? { title: null } : null,
  };
  // Every layer reuses the *same* colour encoding: Vega-Lite merges same-field
  // colour legends into one, so the legend setting must be identical across
  // layers (differing `disable` flags would conflict).
  const xy = {
    x: {
      field: "x",
      type: "quantitative",
      axis: axisDef(config.xAxis),
      scale: scaleDef(config.xAxis),
    },
    y: {
      field: "y",
      type: "quantitative",
      axis: axisDef(config.yAxis),
      scale: scaleDef(config.yAxis),
    },
  };

  // Encode stroke width / opacity per series only when they actually differ;
  // otherwise set them as constant mark props. Encoding a size/opacity channel
  // on the same field as `color` makes Vega-Lite merge legends and warn.
  const uniformWidth = widths.every((w) => w === widths[0]);
  const uniformOpacity = opacities.every((o) => o === opacities[0]);
  const lineMark: Record<string, unknown> = {
    type: "line",
    interpolate: "linear",
    clip: true,
  };
  if (uniformWidth)
    lineMark.strokeWidth = widths[0] ?? theme.geometry.lineWidth;
  if (uniformOpacity) lineMark.opacity = opacities[0] ?? 1;
  const lineEncoding: Record<string, unknown> = {
    color: colorEnc,
    detail: { field: "s", type: "nominal" },
  };
  if (!uniformWidth) {
    lineEncoding.strokeWidth = {
      field: "key",
      // Ordinal: the domain fixes the order. A nominal size channel makes
      // Vega-Lite warn "should not be used with an unsorted discrete field".
      type: "ordinal",
      scale: { domain: keys, range: widths },
      legend: null,
    };
  }
  if (!uniformOpacity) {
    lineEncoding.opacity = {
      field: "key",
      type: "ordinal",
      scale: { domain: keys, range: opacities },
      legend: null,
    };
  }

  const extras: Record<string, Row> = {};
  const rows = config.series.flatMap((s) => {
    const values = lineRows(s);
    Object.assign(extras, uncertainty(values, s, colorEnc));
    return values;
  });
  const extraLayers = Object.keys(extras)
    .sort()
    .map((k) => extras[k]);
  // The legend draws its symbols from the first layer, a pale band or rule.
  if (extraLayers.length && config.showLegend)
    colorEnc.legend = { title: null, symbolOpacity: 1 };
  return clean({
    $schema: VL_SCHEMA,
    config: vegaConfig(theme),
    width,
    height,
    autosize: { type: "fit", contains: "padding" },
    data: rows.length ? { name: "table", values: rows } : { name: "table" },
    encoding: xy,
    layer: [
      ...extraLayers,
      {
        // Params belong to exactly one unit layer. At the top level of a
        // layered spec Vega-Lite copies them into every layer and Vega then
        // throws "Duplicate signal name" while compiling stays silent.
        params: interactionParams(["x", "y"]),
        mark: lineMark,
        encoding: lineEncoding,
      },
      {
        transform: [{ filter: { field: "key", oneOf: markerKeys } }],
        mark: {
          type: "point",
          filled: true,
          size: theme.geometry.markerSize ** 2,
          clip: true,
        },
        encoding: { color: colorEnc },
      },
      {
        // Invisible wide hit target → precise hover tooltip + click datum.
        mark: { type: "point", opacity: 0, size: 160, clip: true },
        encoding: {
          color: colorEnc,
          tooltip: [
            { field: "key", type: "nominal", title: "series" },
            { field: "x", type: "quantitative", format: ".4g" },
            { field: "y", type: "quantitative", format: ".4g" },
          ],
        },
      },
    ],
  });
}

export function scatterRows(
  config: ScatterChartConfig,
  color?: Row,
  solid?: string,
) {
  const colors = config.marker?.color;
  const values = config.points.map(({ x, y, customdata }, i) =>
    clean({
      i,
      x,
      y,
      customdata,
      c: Array.isArray(colors) ? colors[i] : undefined,
    }),
  );
  const extra = Object.values(uncertainty(values, config, color, solid));
  return { values, extra };
}

/** SCATTER — points + optional highlight ring + optional colour channel. */
export function scatterSpec(
  config: ScatterChartConfig,
  theme: ChartTheme,
  spec?: SpecSize,
): VegaLiteSpec {
  const marker = config.marker ?? {};
  const colorArr = Array.isArray(marker.color) ? marker.color : null;
  const numeric = colorArr !== null && typeof colorArr[0] === "number";
  const { width, height } = size(spec);

  let colorEnc: Record<string, unknown> | undefined;
  if (numeric) {
    colorEnc = {
      field: "c",
      type: "quantitative",
      scale: { scheme: marker.colorscale ?? theme.scheme.sequential },
      legend: marker.showscale ? {} : null,
    };
  } else if (colorArr) {
    colorEnc = { field: "c", type: "nominal", scale: null, legend: null };
  }
  const markSize = (marker.size ?? theme.geometry.markerSize) ** 2;

  const layers: Record<string, unknown>[] = [
    {
      params: interactionParams(["x", "y"]),
      data: { name: "table" },
      mark: clean({
        type: "point",
        filled: true,
        size: markSize,
        clip: true,
        color: colorEnc
          ? undefined
          : ((marker.color as string) ?? theme.palette[0]),
      }),
      encoding: clean({
        x: {
          field: "x",
          type: "quantitative",
          axis: axisDef(config.xAxis),
          scale: scaleDef(config.xAxis),
        },
        y: {
          field: "y",
          type: "quantitative",
          axis: axisDef(config.yAxis),
          scale: scaleDef(config.yAxis),
        },
        color: colorEnc,
        tooltip: [
          { field: "x", type: "quantitative", format: ".4g" },
          { field: "y", type: "quantitative", format: ".4g" },
        ],
      }),
    },
    {
      data: { name: "highlight" },
      mark: {
        type: "point",
        filled: false,
        size: markSize * 4,
        stroke: theme.highlightRing,
        strokeWidth: 2,
        clip: true,
      },
      encoding: {
        x: { field: "x", type: "quantitative" },
        y: { field: "y", type: "quantitative" },
      },
    },
  ];

  const mark = layers[0].mark as Row;
  const { values, extra } = scatterRows(config, colorEnc, mark.color as string);
  if (values.length) layers[0].data = { name: "table", values };
  if (extra.length) {
    const encoding = layers[0].encoding as Row;
    return {
      $schema: VL_SCHEMA,
      config: vegaConfig(theme),
      width,
      height,
      autosize: { type: "fit", contains: "padding" },
      data: { name: "table", values },
      encoding,
      layer: [...extra, { params: layers[0].params, mark }, layers[1]],
    };
  }
  return clean({
    $schema: VL_SCHEMA,
    config: vegaConfig(theme),
    width,
    height,
    autosize: { type: "fit", contains: "padding" },
    layer: layers,
  });
}

function barRows(config: BarChartConfig): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const stack = (config.mode ?? "group") === "stack";
  config.series.forEach((s, o) => {
    if ((s.type ?? "bar") !== "bar") return;
    const key = s.label ?? s.id;
    s.points.forEach((p, i) => {
      out.push({
        s: s.id,
        key,
        i,
        cat: p.x,
        val: p.y,
        text: p.text,
        customdata: p.customdata,
        // Stack order: the first series sits on the axis.
        o: stack ? o : undefined,
      });
    });
  });
  return out;
}

function barLineRows(config: BarChartConfig): Record<string, unknown>[] {
  const lineSeries = config.series.filter((s) => s.type === "line");
  if (lineSeries.length === 0) return [];
  const stack = (config.mode ?? "group") === "stack";
  const cumulative: number[] = [];
  if (stack) {
    for (const s of config.series) {
      if ((s.type ?? "bar") !== "bar") continue;
      s.points.forEach((p, i) => {
        cumulative[i] = (cumulative[i] ?? 0) + (p.y ?? 0);
      });
    }
  }
  const out: Record<string, unknown>[] = [];
  for (const s of lineSeries) {
    const key = s.label ?? s.id;
    s.points.forEach((p, i) => {
      out.push({
        s: s.id,
        key,
        i,
        cat: p.x,
        val: stack ? (cumulative[i] ?? 0) : p.y,
        customdata: p.customdata,
      });
    });
  }
  return out;
}

export function barData(config: BarChartConfig): Record<string, unknown[]> {
  const table = barRows(config),
    line = barLineRows(config);
  return line.length ? { table, line } : { table };
}

/** BAR — stack / group / overlay, vertical or horizontal, line-over-bars. */
export function barSpec(
  config: BarChartConfig,
  theme: ChartTheme,
  spec?: SpecSize,
): VegaLiteSpec {
  const mode = config.mode ?? "group";
  const horizontal = (config.orientation ?? "v") === "h";
  const { width, height } = size(spec);

  const keys: string[] = [];
  const colors: string[] = [];
  config.series.forEach((s: BarSeriesConfig, i) => {
    const key = s.label ?? s.id;
    if (keys.includes(key)) return;
    keys.push(key);
    colors.push(s.color ?? theme.palette[i % theme.palette.length]);
  });
  const colorEnc = {
    field: "key",
    type: "nominal",
    scale: { domain: keys, range: colors },
    legend: config.showLegend ? { title: null } : null,
  };

  const catAxis = horizontal ? config.yAxis : config.xAxis;
  const valAxis = horizontal ? config.xAxis : config.yAxis;
  const catChannel = horizontal ? "y" : "x";
  const valChannel = horizontal ? "x" : "y";
  const offsetChannel = horizontal ? "yOffset" : "xOffset";

  const catEnc = {
    field: "cat",
    type: "nominal",
    // null: categories stay in data order, not alphabetical.
    sort: null,
    axis: axisDef(catAxis),
    scale: { paddingInner: config.bargap ?? theme.geometry.barGap },
  };
  const valEnc: Record<string, unknown> = clean({
    field: "val",
    type: "quantitative",
    axis: axisDef(valAxis),
    // Bars keep Vega-Lite's zero-based scale unless the axis is log or fixed.
    scale:
      valAxis?.type === "log" || valAxis?.range ? scaleDef(valAxis) : undefined,
  });
  valEnc.stack = mode === "stack" ? true : null;

  const barEncoding: Record<string, unknown> = clean({
    [catChannel]: catEnc,
    [valChannel]: valEnc,
    color: colorEnc,
    [offsetChannel]: mode === "group" ? { field: "key" } : undefined,
    opacity: mode === "overlay" ? { value: 0.65 } : undefined,
    order: mode === "stack" ? { field: "o", type: "quantitative" } : undefined,
    tooltip: [
      { field: "cat", type: "nominal" },
      { field: "val", type: "quantitative", format: ".4g" },
      { field: "key", type: "nominal", title: "series" },
    ],
  });

  const data = barData(config);
  const layers: Record<string, unknown>[] = [
    {
      // Only the value axis is continuous; the category axis is a band scale
      // and cannot take a scale binding.
      params: interactionParams([valChannel]),
      data: { name: "table", values: data.table },
      mark: { type: "bar", clip: true },
      encoding: barEncoding,
    },
  ];

  // Optional line-over-bars overlay (fed via the "line" dataset).
  const hasLine = config.series.some((s) => s.type === "line");
  if (hasLine) {
    layers.push({
      data: { name: "line", values: data.line },
      mark: { type: "line", point: true, strokeWidth: 2, clip: true },
      encoding: {
        [catChannel]: { field: "cat", type: "nominal" },
        [valChannel]: { field: "val", type: "quantitative" },
        color: colorEnc,
        detail: { field: "key", type: "nominal" },
      },
    });
  }

  return clean({
    $schema: VL_SCHEMA,
    config: vegaConfig(theme),
    width,
    height,
    autosize: { type: "fit", contains: "padding" },
    layer: layers,
  });
}

const toIso = (value: Date | string | number): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return new Date(value).toISOString();
  return value;
};

export function ganttRows(config: GanttChartConfig): Record<string, unknown>[] {
  return config.tasks.map((t) => ({
    id: t.id,
    label: t.label,
    start: toIso(t.start),
    end: toIso(t.end),
    group: t.statusGroup,
    groupLabel: config.statusLabels?.[t.statusGroup] ?? t.statusGroup,
    customdata: t.customdata ?? null,
  }));
}

/** GANTT — one time-spanning bar per task, coloured by status group. */
export function ganttSpec(
  config: GanttChartConfig,
  theme: ChartTheme,
  spec?: SpecSize,
): VegaLiteSpec {
  const present = [...new Set(config.tasks.map((t) => t.statusGroup))];
  const order = config.statusOrder ?? [];
  const groups = [
    ...order.filter((g) => present.includes(g)),
    ...present.filter((g) => !order.includes(g)),
  ];
  const groupLabels = groups.map((g) => config.statusLabels?.[g] ?? g);
  const colors = groups.map((g) => config.statusColors[g] ?? unknownStatusMark);
  const opacities = groups.map((g) => config.statusOpacity?.[g] ?? 1);
  const labelOrder = [...new Set(config.tasks.map((t) => t.label))];

  const barWidth = config.barWidth ?? 18;
  const rowHeight = config.rowHeight ?? 28;
  const padding = Math.max(0.05, Math.min(0.7, 1 - barWidth / rowHeight));
  const { width } = size(spec);
  const height =
    spec?.height ?? Math.max(160, rowHeight * labelOrder.length + 40);

  return clean({
    $schema: VL_SCHEMA,
    config: vegaConfig(theme),
    width,
    height,
    autosize: { type: "fit", contains: "padding" },
    data: { name: "table", values: ganttRows(config) },
    // A unit spec, so the params sit at the top level. Only the temporal axis
    // is continuous; the task-label axis is a band scale.
    params: interactionParams(["x"]),
    mark: { type: "bar", cornerRadius: 2, clip: true },
    encoding: {
      x: {
        field: "start",
        type: "temporal",
        axis: axisDef(config.xAxis),
        title: null,
      },
      x2: { field: "end" },
      y: {
        field: "label",
        type: "nominal",
        sort: labelOrder,
        scale: { paddingInner: padding },
        axis: { title: null },
      },
      color: {
        field: "groupLabel",
        type: "nominal",
        scale: { domain: groupLabels, range: colors },
        legend:
          (config.showLegend ?? true)
            ? { title: null, orient: "bottom" }
            : null,
      },
      opacity: {
        field: "group",
        // Ordinal: Vega-Lite drops an opacity scale on a nominal field.
        type: "ordinal",
        scale: { domain: groups, range: opacities },
        legend: null,
      },
      tooltip: [
        { field: "label", type: "nominal" },
        { field: "start", type: "temporal" },
        { field: "end", type: "temporal" },
        { field: "groupLabel", type: "nominal", title: "status" },
      ],
    },
  });
}

export function lineRows(series: LineChartConfig["series"][number]) {
  return (series.initialPoints ?? []).map(({ x, y }, i) => ({
    s: series.id,
    key: series.label ?? series.id,
    i,
    x,
    y,
  }));
}

type Row = Record<string, unknown>;
type Axis = "x" | "y";
function bounds(values: number[], given: Bounds) {
  const error = "sd" in given ? given.sd : given;
  if (
    Array.isArray(error) &&
    (values.length !== error.length || error.some((e) => e < 0))
  )
    throw new Error("Expected one nonnegative error per value");
  const { lower, upper } = Array.isArray(error)
    ? {
        lower: values.map((v, i) => v - error[i]),
        upper: values.map((v, i) => v + error[i]),
      }
    : error;
  if (
    lower.length !== values.length ||
    upper.length !== values.length ||
    lower.some((v, i) => v > upper[i])
  )
    throw new Error("Expected ordered bounds for each value");
  return { lower, upper };
}

/** Add columns to freshly built rows and produce one layer per interval kind. */
export function uncertainty(
  rows: Row[],
  series: Uncertainty,
  color?: Row,
  solid?: string,
) {
  const layers: Record<string, Row> = {};
  if (!rows.length) return layers;
  for (const kind of ["band", "xerr", "yerr"] as const) {
    const error = series[kind];
    if (!error) continue;
    const band = kind === "band",
      axis = kind === "xerr" ? "x" : "y";
    const { lower, upper } = bounds(
      rows.map((r) => Number(r[axis])),
      error,
    );
    const low = `${kind}Low`,
      high = `${kind}High`;
    rows.forEach((r, i) => {
      r[low] = lower[i];
      r[high] = upper[i];
    });
    layers[low] = {
      transform: [{ filter: { field: low, valid: true } }],
      mark: clean({
        type: band ? "area" : "rule",
        clip: true,
        opacity: band ? 0.2 : undefined,
        color: solid,
      }),
      encoding: clean({
        [axis]: { field: low, type: "quantitative", stack: null },
        [`${axis}2`]: { field: high },
        color,
        detail: band ? { field: "s", type: "nominal" } : undefined,
      }),
    };
  }
  return layers;
}
export interface IntervalConfig {
  categories: string[];
  series: {
    id: string;
    label?: string;
    color?: string;
    values: number[];
    xerr?: Bounds;
  }[];
  labels?: boolean;
  xAxis?: AxisConfig;
  yAxis?: AxisConfig;
}
/** Horizontal intervals, dodged by series. Labels sit outside the interval, away from zero. */
export function intervalSpec(
  config: IntervalConfig,
  theme: ChartTheme,
  spec?: SpecSize,
): VegaLiteSpec {
  const { categories, series, labels } = config;
  const { width, height } = size(spec);
  const keys = series.map((s) => s.label ?? s.id);
  const colors = series.map(
    (s, i) => s.color ?? theme.palette[i % theme.palette.length],
  );
  const rows = series.flatMap((s, i) => {
    if (s.values.length !== categories.length)
      throw new Error("Expected one value per category");
    const { lower, upper } = bounds(s.values, s.xerr ?? s.values.map(() => 0));
    return categories.map((cat, j) => ({
      cat,
      key: keys[i],
      val: s.values[j],
      low: lower[j],
      high: upper[j],
      left: upper[j] < 0,
    }));
  });
  const x = {
    type: "quantitative",
    axis: axisDef(config.xAxis),
    scale: scaleDef(config.xAxis),
  };
  const encoding = {
    y: {
      field: "cat",
      type: "nominal",
      sort: categories,
      axis: axisDef(config.yAxis),
      scale: { paddingInner: 0.3, domain: categories },
    },
    yOffset: { field: "key", type: "nominal", sort: keys },
    color: {
      field: "key",
      type: "nominal",
      scale: { domain: keys, range: colors },
      legend: keys.length > 1 ? { title: null, orient: "bottom" } : null,
    },
  };
  const layer: Row[] = [
    {
      mark: { type: "rule" },
      encoding: { x: { ...x, field: "low" }, x2: { field: "high" } },
    },
    {
      mark: {
        type: "point",
        filled: true,
        size: theme.geometry.markerSize ** 2,
      },
      encoding: { x: { ...x, field: "val" } },
    },
  ];
  if (labels)
    for (const left of [false, true])
      layer.push({
        transform: [{ filter: { field: "left", equal: left } }],
        mark: {
          type: "text",
          align: left ? "right" : "left",
          dx: left ? -7 : 7,
        },
        encoding: {
          x: { ...x, field: left ? "low" : "high" },
          text: { field: "val", type: "quantitative", format: ".2f" },
        },
      });
  return {
    $schema: VL_SCHEMA,
    config: vegaConfig(theme),
    width,
    height,
    autosize: { type: "fit", contains: "padding" },
    data: { values: rows },
    encoding,
    layer,
  };
}

type Position = number | string;
export type Annotation = { color?: string; label?: string } & (
  | { type: "span"; axis: Axis; at: Position; end: Position; opacity?: number }
  | { type: "rule"; axis: Axis; at: Position; dash?: number[]; width?: number }
  | {
      type: "text";
      x: Position;
      y: Position;
      label: string;
      dx?: number;
      dy?: number;
    }
  | {
      type: "bracket";
      x: Position;
      y: Position;
      x2: Position;
      y2: Position;
      label: string;
    }
);
const mid = (a: unknown, b: unknown) =>
  typeof a === "number" && typeof b === "number" ? (a + b) / 2 : a;
/** Attach data-space references, background spans, text or two-ended brackets. */
export function annotateSpec(
  spec: VegaLiteSpec,
  marks: Annotation[],
): VegaLiteSpec {
  const { encoding, layer, mark, params, transform, ...result } = spec;
  const layers: Row[] = (
    (layer as Row[]) ?? [clean({ mark, params, transform })]
  ).map((l) => ({
    ...l,
    encoding: { ...(encoding as Row), ...(l.encoding as Row) },
  }));
  const axis = (k: string) =>
    layers.map((l) => (l.encoding as Record<string, Row>)[k]).find(Boolean);
  // Categories in data order. A layer with `sort: null` placed before the data
  // makes Vega-Lite sort the merged domain, so an annotation names them.
  const categories = (k: string) => {
    const out: unknown[] = [];
    for (const l of layers) {
      const field = (l.encoding as Record<string, Row>)[k]?.field;
      const rows = ((l.data as Row)?.values ?? (spec.data as Row)?.values) as
        | Row[]
        | undefined;
      if (typeof field !== "string" || !rows) continue;
      for (const r of rows) if (!out.includes(r[field])) out.push(r[field]);
    }
    return out;
  };
  const domains: Record<string, unknown[]> = {
    x: categories("x"),
    y: categories("y"),
  };
  const ordered = (k: string) =>
    axis(k)?.type === "nominal" && axis(k)?.sort === null && domains[k].length
      ? { domain: domains[k] }
      : undefined;
  for (const m of marks) {
    const color = m.color ?? (spec.config as { axis: Row }).axis.labelColor;
    function add(type: string, row: Row, props: Row) {
      const enc: Row = Object.fromEntries(
        Object.keys(row).map((k) => [
          k,
          k.endsWith("2")
            ? { field: k }
            : clean({
                field: k,
                type: axis(k)?.type ?? "quantitative",
                sort: axis(k)?.sort,
                scale: ordered(k),
              }),
        ]),
      );
      if (type === "text") {
        row.label = m.label;
        enc.text = { field: "label", type: "nominal" };
      }
      const unit = {
        data: { values: [row] },
        mark: { type, color, ...props },
        encoding: enc,
      };
      if (type === "rect") layers.unshift(unit);
      else layers.push(unit);
    }
    if (m.type === "span")
      add(
        "rect",
        m.at === m.end
          ? { [m.axis]: m.at }
          : { [m.axis]: m.at, [`${m.axis}2`]: m.end },
        { opacity: m.opacity ?? 0.1 },
      );
    else if (m.type === "rule") {
      add(
        "rule",
        { [m.axis]: m.at },
        { strokeDash: m.dash ?? [5, 3], strokeWidth: m.width ?? 1 },
      );
      if (m.label)
        add(
          "text",
          { [m.axis]: m.at },
          {
            align: m.axis === "y" ? "right" : "left",
            dx: m.axis === "y" ? -5 : 5,
            dy: -12,
          },
        );
    } else if (m.type === "text")
      add("text", { x: m.x, y: m.y }, { dx: m.dx ?? 0, dy: m.dy ?? 0 });
    else if (m.type === "bracket") {
      const { x, y, x2, y2 } = m;
      add("rule", { x, y, x2, y2 }, { strokeWidth: 1 });
      for (const [u, v] of [
        [x, y],
        [x2, y2],
      ])
        add(
          "tick",
          { x: u, y: v },
          {
            orient: x === x2 ? "horizontal" : "vertical",
            size: 10,
            opacity: 1,
          },
        );
      add(
        "text",
        // A category has no midpoint: the label sits at the first end.
        { x: mid(x, x2), y: mid(y, y2) },
        { align: "left", dx: 7, dy: x === x2 ? 0 : -9 },
      );
    } else throw new Error("Unknown annotation");
  }
  return { ...result, layer: layers };
}

export interface Panel {
  spec: VegaLiteSpec;
  title: string;
  ratio?: number;
}
/** Lettered row, column or grid. Width is the pixel width of a ratio-one panel. */
export function panelsSpec(
  panels: Panel[],
  {
    layout = "row",
    columns = 2,
    title = "",
    subtitle = "",
    caption = "",
    width = 320,
  }: {
    layout?: "row" | "column" | "grid";
    columns?: number;
    title?: string;
    subtitle?: string;
    caption?: string;
    width?: number;
  } = {},
): VegaLiteSpec {
  const key = { row: "hconcat", column: "vconcat", grid: "concat" }[layout];
  if (!panels.length || width <= 0 || panels.some((p) => (p.ratio ?? 1) <= 0))
    throw new Error("Expected panels with positive widths");
  if (layout === "grid" && (!Number.isInteger(columns) || columns < 1))
    throw new Error("Expected a positive column count");
  const children = panels.map((p, i) => {
    const { config, $schema, autosize, params, ...child } = p.spec;
    if (Array.isArray(child.layer))
      child.layer = child.layer.map(({ params, ...l }: Row) => {
        const source = l.data as Row | undefined;
        if (source?.values) l.data = { values: source.values };
        else if (source?.name === "highlight") l.data = { values: [] };
        return l;
      });
    if ((child.data as Row)?.values)
      child.data = { values: (child.data as Row).values };
    return {
      ...child,
      width: width * (p.ratio ?? 1),
      title: {
        text: `${String.fromCharCode(97 + i)}   ${p.title}`,
        anchor: "start",
      },
    };
  });
  let body: Row = {
    [key]: children,
    resolve: { scale: { color: "independent" } },
  };
  if (layout === "grid") body.columns = columns;
  if (caption)
    body = {
      vconcat: [
        body,
        {
          width,
          height: 14,
          data: { values: [{}] },
          mark: { type: "text", align: "left", x: 0, text: caption },
        },
      ],
    };
  return {
    $schema: VL_SCHEMA,
    config: panels[0].spec.config,
    title: { text: title, subtitle, anchor: "start" },
    ...body,
  };
}
