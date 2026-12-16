import type {
  FigureMode,
  VegaFigure,
  VegaFigureSession,
} from "./figure_session";
import { trackRender } from "./report";
import {
  type VegaLiteSpec,
  ZOOM_EVENT_FLAG,
  type ZoomChannel,
  zoomParamsOf,
} from "./specs";
import { type ChartTheme, resolveTheme } from "./theme";
import type { ThemeMode } from "./types";
import { loadVegaEmbed, type VegaEmbed } from "./vega_loader";

/** A scenegraph item's box, in the plot rectangle's coordinate frame. */
export interface Bounds {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

interface SceneItem {
  role?: string;
  bounds?: Bounds;
  items?: SceneItem[];
}

/** Minimal shape of the vega-embed result we depend on. */
export interface EmbedResult {
  vgSpec?: { marks?: { type: string; name?: string }[] };
  view: {
    data(name: string, values?: unknown[]): unknown;
    /** Incremental insert; does not rebuild the dataset. */
    insert(name: string, tuples: unknown[]): unknown;
    resize(): { run(): unknown };
    run(): unknown;
    /** Top-left of the plot rectangle within the rendered element. */
    origin(): number[];
    signal(name: string, value?: unknown): unknown;
    runAsync?(): Promise<unknown>;
    toImageURL?(type: string, scaleFactor?: number): Promise<string>;
    toSVG?(scaleFactor?: number): Promise<string>;
    /** Named scale: data value → plot-local pixel (undefined if missing). */
    scale(name: string): ((value: number) => number) | undefined;
    scenegraph(): { root: SceneItem };
    addEventListener(
      type: string,
      handler: (e: unknown, item?: unknown) => void,
    ): void;
    finalize(): void;
  };
}

/** A wheel event carrying the axis-gutter flags the zoom params filter on. */
type ZoomWheelEvent = WheelEvent & {
  [ZOOM_EVENT_FLAG.x]?: boolean;
  [ZOOM_EVENT_FLAG.y]?: boolean;
};

/**
 * Which axis, if any, the pointer sits on. All coordinates share the plot
 * rectangle's frame: its interior is `[0, width] × [0, height]`, so an axis
 * governing x lies above or below it and one governing y lies beside it.
 *
 * `axes` must be the `role: "axis"` scenegraph items. Vega emits one per axis
 * plus one per grid; a grid's box *is* the plot edge, so its centre lands on
 * the boundary and it classifies as neither gutter. Legends carry
 * `role: "legend"` and never reach here — a legend drawn under the x axis
 * (gantt) must stay inert.
 */
export function axisChannelAt(
  axes: Bounds[],
  x: number,
  y: number,
  width: number,
  height: number,
): ZoomChannel | null {
  if (x >= 0 && x <= width && y >= 0 && y <= height) return null;
  for (const box of axes) {
    if (x < box.x1 || x > box.x2 || y < box.y1 || y > box.y2) continue;
    const centreY = (box.y1 + box.y2) / 2;
    if (centreY > height || centreY < 0) return "x";
    const centreX = (box.x1 + box.x2) / 2;
    if (centreX < 0 || centreX > width) return "y";
  }
  return null;
}

/** Boxes of every axis Vega drew, in the plot rectangle's frame. */
function axisBounds(root: SceneItem): Bounds[] {
  const out: Bounds[] = [];
  for (const frame of root.items ?? [])
    for (const item of frame.items ?? [])
      if (item.role === "axis" && item.bounds) out.push(item.bounds);
  return out;
}

/**
 * Shared lifecycle for every chart: lazy vega-embed load, spec→embed render,
 * cheap streaming data updates (`view.data(name, rows)`), rAF-debounced
 * re-embed on resize, `<html class="dark">` theme tracking, and click→datum
 * wiring. Subclasses implement {@link buildSpec} (produce a Vega-Lite spec —
 * the portable intermediate language) and {@link datasets} (current rows per
 * named dataset), and optionally {@link onDatum} (turn a clicked datum into a
 * typed event).
 */
export abstract class VegaChart {
  protected readonly container: HTMLElement;
  protected themeMode: ThemeMode;
  protected presetName: string | undefined;
  protected disposed = false;
  protected embed: VegaEmbed | null = null;
  protected result: EmbedResult | null = null;
  /** The Vega-Lite spec of the last embed (what is on screen). */
  protected lastSpec: VegaLiteSpec | null = null;
  protected readonly mountPromise: Promise<void>;
  private resizeObserver: ResizeObserver | null = null;
  private themeObserver: MutationObserver | null = null;
  private detachAxisZoom: (() => void) | null = null;
  /** The element Vega rendered into, and whether its spec declares zoom params. */
  private rendered: Element | null = null;
  private zoomable = false;
  private resizeRaf: number | null = null;
  private lastW = 0;
  private lastH = 0;
  private figure?: VegaFigure;
  private openingFigure?: Promise<VegaFigure>;
  private currentSource: VegaLiteSpec = {};
  private project?: (source: VegaLiteSpec) => VegaLiteSpec;
  private renderInFlight: Promise<void> | null = null;

  constructor(
    container: HTMLElement,
    themeMode: ThemeMode,
    presetName?: string,
  ) {
    this.container = container;
    this.themeMode = themeMode;
    this.presetName = presetName;
    // Pin layout before the first embed — vega-embed injects `.vega-embed
    // { display:inline-block; position:relative }` which would otherwise
    // shrink-wrap the host to the SVG and break ResizeObserver on parent
    // resizes (sidebars, dialogs, responsive cards).
    this.pinHostLayout();
    this.mountPromise = this.mount();
    this.setupResizeObserver();
    this.detachAxisZoom = this.bindAxisHoverZoom();
    if (this.themeMode === "auto") this.setupThemeObserver();
  }

  /**
   * Keep the host on its allocated layout box. Inline styles beat the
   * stylesheet vega-embed injects after page CSS (same specificity, later
   * rule would win). We only force `display` / overflow / box-sizing —
   * position and size stay under the host author's control (absolute fill,
   * flex child, aspect-ratio card, …).
   */
  private pinHostLayout(): void {
    const { style } = this.container;
    style.display = "block";
    style.overflow = style.overflow || "hidden";
    style.boxSizing = "border-box";
    if (!style.minWidth) style.minWidth = "0";
    if (!style.minHeight) style.minHeight = "0";
  }

  /** The spec on screen, after presets and interaction were applied. */
  get renderedSpec(): VegaLiteSpec | null {
    return this.lastSpec;
  }

  /**
   * Zoom every bound continuous axis about its centre. `factor` < 1 zooms
   * in, > 1 zooms out. View state only; {@link resize} restores the spec.
   */
  async zoomBy(factor: number): Promise<void> {
    await this.mountPromise;
    const view = this.result?.view;
    if (!view || !this.lastSpec || !(factor > 0)) return;
    for (const param of zoomParamsOf(this.lastSpec)) {
      for (const channel of param.select.encodings) {
        const scale = view.scale(channel) as unknown as
          | { domain?: () => unknown[] }
          | undefined;
        const domain = scale?.domain?.().map(Number);
        if (!domain || domain.length < 2) continue;
        const [lo, hi] = domain as [number, number];
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
        const centre = (lo + hi) / 2;
        const half = ((hi - lo) / 2) * factor;
        view.signal(`${param.name}_${channel}`, [centre - half, centre + half]);
      }
    }
    await (view.runAsync?.() ?? view.run());
  }

  /** The chart as a PNG data URL (at `scale` × CSS pixels) or SVG markup. */
  async exportImage(format: "png" | "svg", scale = 2): Promise<string> {
    await this.mountPromise;
    const view = this.result?.view;
    if (!view) throw new Error("the chart has not rendered");
    if (format === "svg") {
      if (!view.toSVG) throw new Error("this Vega view cannot export SVG");
      return view.toSVG();
    }
    if (!view.toImageURL) throw new Error("this Vega view cannot export PNG");
    return view.toImageURL("png", scale);
  }

  /** Resolves once the initial render completes. */
  ready(): Promise<void> {
    return this.mountPromise;
  }

  /** Observe or edit the chart through the same mounted Vega View and data buffers. */
  async figureSession(
    mode: FigureMode = "readonly",
    name = "figure",
    signal?: AbortSignal,
  ): Promise<VegaFigureSession> {
    await this.ready();
    if (this.disposed) throw new Error("Figure has closed.");
    this.openingFigure ??= Promise.all([
      import("./figure_session"),
      import("./engines/vega/vega_engine"),
    ]).then(([{ VegaFigure }, { VegaEngine }]) => {
      if (this.disposed) throw new Error("Figure has closed.");
      const engine = new VegaEngine(
        {},
        {
          source: () => this.currentSource,
          snapshot: () => {
            const datasets = this.datasets();
            if (!Object.keys(datasets).length) return this.currentSource;
            return {
              ...this.currentSource,
              datasets: {
                ...(this.currentSource.datasets as object),
                ...datasets,
              },
            };
          },
          marks: () => this.result?.vgSpec?.marks ?? [],
          capture: () => this.exportImage("svg"),
          draw: async (project) => {
            if (this.disposed) throw new Error("Figure has closed.");
            this.project = project;
            await this.render();
          },
        },
      );
      this.figure = new VegaFigure(name, engine);
      return this.figure;
    });
    return (await this.openingFigure).observe(mode, signal);
  }

  async resize(): Promise<void> {
    await this.mountPromise;
    if (this.disposed) return;
    await this.render();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.figure?.close();
    if (
      this.resizeRaf !== null &&
      typeof cancelAnimationFrame !== "undefined"
    ) {
      cancelAnimationFrame(this.resizeRaf);
    }
    this.resizeObserver?.disconnect();
    this.themeObserver?.disconnect();
    this.detachAxisZoom?.();
    this.resizeObserver = null;
    this.themeObserver = null;
    this.detachAxisZoom = null;
    this.result?.view.finalize();
    this.result = null;
    this.rendered = null;
  }

  /** Build the Vega-Lite spec for the current state + theme. */
  protected abstract buildSpec(
    theme: ChartTheme,
    size: { width: number; height: number },
  ): VegaLiteSpec | Promise<VegaLiteSpec>;

  /** Raw specs receive the host theme and interactions after author edits are applied. */
  protected prepareSpec(
    source: VegaLiteSpec,
    _theme: ChartTheme,
    _size: { width: number; height: number },
  ): VegaLiteSpec {
    return source;
  }

  /** Current rows per named dataset referenced by the spec. */
  protected abstract datasets(): Record<string, unknown[]>;

  /** Handle a clicked datum. Default: no-op. */
  protected onDatum(_datum: Record<string, unknown>): void {}

  private async mount(): Promise<void> {
    this.embed = await loadVegaEmbed();
    if (this.disposed) return;
    await this.render();
  }

  /** Full re-embed. Serialised so a theme/resize fire can't interleave. */
  protected async render(): Promise<void> {
    while (this.renderInFlight) await this.renderInFlight;
    const run = this.renderImpl();
    // Await the bookkeeping promise, not `run` alone — otherwise
    // `run.finally(...)` is an unhandled rejection when embed throws
    // (empty chart, no console line).
    const tracked = run.finally(() => {
      if (this.renderInFlight === tracked) this.renderInFlight = null;
    });
    this.renderInFlight = tracked;
    return tracked;
  }

  private async renderImpl(): Promise<void> {
    if (!this.embed || this.disposed) return;
    // Re-assert after every embed: finalize/classList churn must not restore
    // shrink-wrap and freeze the chart at the previous pixel size.
    this.pinHostLayout();
    // Host element → page body type/color so docs charts match .md-typeset.
    const theme = resolveTheme(this.themeMode, this.presetName, this.container);
    const { width, height } = this.dims();
    this.lastW = width;
    this.lastH = height;
    const base = await this.buildSpec(theme, { width, height });
    const source = this.project ? this.project(base) : base;
    const spec = this.prepareSpec(source, theme, { width, height });
    this.lastSpec = spec;
    this.result?.view.finalize();
    this.result = null;
    this.rendered = null;
    const result = (await this.embed(
      this.container,
      withRows(spec, this.datasets()) as never,
      {
        actions: false,
        // Canvas only — SVG is never used (perf + consistent hit-testing).
        renderer: "canvas",
        tooltip: true,
      },
    )) as unknown as EmbedResult;
    this.pinHostLayout();
    if (spec.hconcat || spec.vconcat || spec.concat) {
      // Concat has intrinsic child sizes. Preserve the aspect of the entire
      // canvas (including titles and legends) inside a smaller host.
      const canvas = this.container.querySelector("canvas");
      if (canvas) {
        const scale = Math.min(
          1,
          width / canvas.clientWidth,
          height / canvas.clientHeight,
        );
        canvas.style.width = `${canvas.clientWidth * scale}px`;
        canvas.style.height = `${canvas.clientHeight * scale}px`;
      }
    }
    if (this.disposed) {
      result.view.finalize();
      return;
    }
    this.feed(result);
    result.view.addEventListener("click", (_e, item) => {
      const datum = (item as { datum?: Record<string, unknown> } | undefined)
        ?.datum;
      if (datum) this.onDatum(datum);
    });
    // A spec that never went through a builder (RawChart) has no zoom params,
    // so its wheels can skip the hit test entirely.
    this.zoomable = zoomParamsOf(spec).length > 0;
    // Hit-test against the Vega container, not an inner canvas/SVG.
    // Container mode is the interaction surface: both renderers live inside
    // it, and `view.origin()` is relative to this element.
    this.rendered = this.container;
    this.result = result;
    this.currentSource = source;
    this.figure?.invalidate(false);
    this.afterRender(result);
  }

  /** Hook after a successful embed. Default no-op. */
  protected afterRender(_result: EmbedResult): void {}

  /**
   * Wheel interaction for scale zoom:
   * - Axis gutter → that axis alone (classic molplot behaviour)
   * - Plot interior → both continuous axes (embed-friendly; chat ScrollAreas
   *   no longer need Shift+wheel for a first useful zoom)
   * - Shift+wheel still works via the VL filter without flags
   *
   * Bound once on `container` (vega-embed never replaces it). Non-passive so
   * we can `preventDefault` and stop the host page/chat from scrolling when
   * a zoom actually applies.
   */
  private bindAxisHoverZoom(): () => void {
    const onWheel = (event: Event): void => {
      if (!this.zoomable || !this.result || !this.rendered) return;
      const { view } = this.result;
      const rect = this.rendered.getBoundingClientRect();
      const [originX, originY] = view.origin();
      const wheel = event as ZoomWheelEvent;
      const width = view.signal("width") as number;
      const height = view.signal("height") as number;
      const localX = wheel.clientX - rect.left - originX;
      const localY = wheel.clientY - rect.top - originY;
      const channel = axisChannelAt(
        axisBounds(view.scenegraph().root),
        localX,
        localY,
        width,
        height,
      );
      if (channel) {
        wheel[ZOOM_EVENT_FLAG[channel]] = true;
        wheel.preventDefault();
        return;
      }
      // Plot interior: stamp both flags so ordinary wheel zooms the chart
      // (otherwise only gutter hits or Shift+wheel did anything).
      const inPlot =
        localX >= 0 && localX <= width && localY >= 0 && localY <= height;
      if (inPlot || wheel.shiftKey) {
        wheel[ZOOM_EVENT_FLAG.x] = true;
        wheel[ZOOM_EVENT_FLAG.y] = true;
        wheel.preventDefault();
      }
    };
    const options: AddEventListenerOptions = { capture: true, passive: false };
    this.container.addEventListener("wheel", onWheel, options);
    return () => this.container.removeEventListener("wheel", onWheel, options);
  }

  /** Push the current datasets into a freshly embedded view. */
  private feed(result: EmbedResult): void {
    const data = this.datasets();
    let changed = false;
    for (const [name, rows] of Object.entries(data)) {
      try {
        result.view.data(name, rows);
        changed = true;
      } catch {
        /* dataset not present in this spec — skip */
      }
    }
    if (changed) result.view.resize().run();
  }

  /** Insert tuples without rebuilding the dataset. False if the view cannot insert. */
  protected async insertData(name: string, rows: unknown[]): Promise<boolean> {
    if (rows.length === 0) return true;
    await this.mountPromise;
    if (this.disposed) return false;
    if (!this.result) return false;
    try {
      this.result.view.insert(name, rows);
      this.result.view.run();
      this.figure?.invalidate(true);
      return true;
    } catch {
      return false;
    }
  }

  /** Cheap in-place data swap (streaming path); re-embeds if no live view. */
  protected async setData(name: string, rows: unknown[]): Promise<void> {
    await this.mountPromise;
    if (this.disposed) return;
    if (this.result) {
      try {
        this.result.view.data(name, rows);
        this.result.view.resize().run();
        this.figure?.invalidate(true);
        return;
      } catch {
        /* fall through to a full re-embed */
      }
    }
    await this.render();
    this.figure?.invalidate(true);
  }

  /** Await mount then re-embed — the entry point full mutators call. */
  protected async rerender(): Promise<void> {
    await this.mountPromise;
    if (this.disposed) return;
    await this.render();
    this.figure?.invalidate(true);
  }

  /**
   * The box the chart must fill. Vega writes pixel sizes onto the embed
   * node; measuring that node and feeding the new height back into the spec
   * grows the chart forever. The layout surface is the parent the element
   * sizes with CSS.
   */
  private layoutElement(): HTMLElement {
    const parent = this.container.parentElement;
    if (parent?.classList?.contains("molplot-chart__surface")) return parent;
    return this.container;
  }

  protected dims(): { width: number; height: number } {
    const rect = this.layoutElement().getBoundingClientRect?.();
    const width = Math.max(1, Math.round(rect?.width || 0) || 640);
    const height = Math.max(1, Math.round(rect?.height || 0) || 320);
    return { width, height };
  }

  /** Whether a ResizeObserver measurement requires a full re-embed. */
  protected resizeChanged(
    previous: { width: number; height: number },
    next: { width: number; height: number },
  ): boolean {
    return previous.width !== next.width || previous.height !== next.height;
  }

  private setupResizeObserver(): void {
    if (typeof ResizeObserver === "undefined") return;
    this.resizeObserver = new ResizeObserver(() => {
      if (this.resizeRaf !== null) return;
      this.resizeRaf = requestAnimationFrame(() => {
        this.resizeRaf = null;
        if (this.disposed) return;
        const { width, height } = this.dims();
        const previous = { width: this.lastW, height: this.lastH };
        this.lastW = width;
        this.lastH = height;
        if (this.resizeChanged(previous, { width, height })) {
          trackRender("failed to resize", this.render());
          return;
        }
        // Container-width specs: tell Vega the box changed without re-embed
        // so pan/zoom domain stays put.
        this.result?.view.resize().run();
      });
    });
    const target = this.layoutElement();
    // Headless doubles are not Elements. A real surface always is.
    if (typeof Element !== "undefined" && !(target instanceof Element)) return;
    this.resizeObserver.observe(target);
  }

  protected setThemeMode(mode: ThemeMode): void {
    if (this.themeMode === mode) return;
    this.themeMode = mode;
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    if (mode === "auto") this.setupThemeObserver();
  }

  private setupThemeObserver(): void {
    if (typeof MutationObserver === "undefined") return;
    if (typeof document === "undefined") return;
    this.themeObserver = new MutationObserver(() => {
      if (this.disposed) return;
      trackRender("failed to re-theme", this.render());
    });
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }
}

/**
 * `spec` with the current rows as Vega-Lite `datasets`, so the first run sees
 * them: a named source embedded empty has no extent, and Vega warns
 * "Infinite extent" once per channel and layer before `feed` fills it. The
 * spec's own datasets win; `lastSpec` keeps the spec without rows.
 */
function withRows(
  spec: VegaLiteSpec,
  rows: Record<string, unknown[]>,
): VegaLiteSpec {
  const own = (spec as { datasets?: Record<string, unknown[]> }).datasets ?? {};
  const seeded = Object.fromEntries(
    Object.entries(rows).filter(
      ([name, values]) => values.length > 0 && !(name in own),
    ),
  );
  if (Object.keys(seeded).length === 0) return spec;
  return { ...spec, datasets: { ...seeded, ...own } } as VegaLiteSpec;
}
