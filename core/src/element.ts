import chevron from "@fluentui/svg-icons/icons/chevron_right_20_regular.svg?raw";
import status from "@fluentui/svg-icons/icons/diamond_dismiss_20_filled.svg?raw";
import type {
  MountedPreviewHeader,
  MountedPreviewNotice,
  PreviewAction,
  PreviewState,
} from "@molcrafts/ui/preview";
import { dark, light } from "./brand";
import {
  type ChartFacts,
  chartFacts,
  renderDataTable,
} from "./element_preview";
import { publicationPaper } from "./figure_paint";
import type { VegaFigureSession } from "./figure_session";
import { getPreset, type PresetName } from "./preset";
import { productMarkUrl } from "./product-mark";
import { RawChart, type RawChartConfig } from "./raw_chart";
import { reportMolplotError } from "./report";
import type { VegaLiteSpec } from "./specs";
import { startupNotice, startupNoticeStyles } from "./startup-notice";
import type { ThemeMode } from "./types";

/**
 * The `<molplot-chart>` custom element — a native Web Component wrapper around
 * {@link RawChart} so a Vega-Lite spec can be dropped straight into Markdown (or
 * any HTML) and rendered live in the browser. The unified molplot preset is
 * injected as the spec `config` (unless the spec carries its own), and
 * `<html class="dark">` is tracked, exactly as {@link RawChart} does.
 *
 * The author-facing content **is a plain Vega-Lite spec** — no bespoke schema.
 * It is read from the first child `<script type="application/json">` block, so
 * multiline JSON with `<`/`>`/braces survives Markdown/HTML sanitization:
 *
 * ```html
 * <molplot-chart preset="molplot" theme="auto">
 *   <script type="application/json">
 *   { "mark": "line",
 *     "data": { "values": [ {"x":0,"y":1}, {"x":1,"y":2} ] },
 *     "encoding": { "x": {"field":"x","type":"quantitative"},
 *                   "y": {"field":"y","type":"quantitative"} } }
 *   </script>
 * </molplot-chart>
 * ```
 *
 * Attributes: `preset` (unified preset name, default the molplot preset),
 * `theme` (`auto` | `light` | `dark`, default `auto`), `interactive` (`false`
 * disables the default pan/zoom bindings), `spec` (inline JSON, a one-line
 * alternative to the script block), `label` (what the figure shows, the
 * header title; default the spec's `title`), and `mode` (`readonly` |
 * `edit`; absent is `readonly`). The header is the MolCrafts preview header
 * from `@molcrafts/ui` (React, in a shadow root): reset view, zoom, fullscreen, a data
 * table, and PNG / SVG export. Edit mode opens the shared figure workbench.
 */

let nextCloseId = 0;

export { reportMolplotError } from "./report";

/** Outcome of reading the author-embedded Vega-Lite spec. */
export type SpecRead =
  | { spec: VegaLiteSpec; reason?: undefined; cause?: undefined }
  | { spec: null; reason: "empty" | "invalid-json"; cause?: unknown };

/**
 * Read the Vega-Lite spec an author embedded in a `<molplot-chart>`. Prefers
 * the first child `<script type="application/json">`, then a `spec` attribute.
 * Distinguishes empty from malformed JSON so the error boundary can log why.
 */
export function readSpec(el: HTMLElement): SpecRead {
  const script = el.querySelector('script[type="application/json"]');
  const raw = script?.textContent ?? el.getAttribute("spec");
  if (!raw?.trim()) return { spec: null, reason: "empty" };
  try {
    return { spec: JSON.parse(raw) as VegaLiteSpec };
  } catch (cause) {
    return { spec: null, reason: "invalid-json", cause };
  }
}

/**
 * Parse the Vega-Lite spec an author embedded in a `<molplot-chart>`. Returns
 * null when no spec is present or the JSON is malformed — the element renders
 * an inline error rather than throwing, so a typo in one doc block never
 * breaks the page.
 */
export function parseSpec(el: HTMLElement): VegaLiteSpec | null {
  return readSpec(el).spec;
}

/** Coerce a `theme` attribute to a valid mode, defaulting to `auto`. */
function parseTheme(value: string | null): ThemeMode {
  return value === "light" || value === "dark" ? value : "auto";
}

/** Interaction is on by default; accept common false-like HTML values. */
export function parseInteractive(value: string | null): boolean {
  if (value === null || value === "") return true;
  return !["false", "0", "off", "none"].includes(value.toLowerCase());
}

/** Parse `4:3`, `4/3`, or a numeric width:height ratio. */
export function parseAspect(value: string | null): number {
  if (!value) return 4 / 3;
  const parts = value.split(/[:/]/).map(Number);
  const ratio =
    parts.length === 2 && parts[0] && parts[1]
      ? parts[0] / parts[1]
      : Number(value);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 4 / 3;
}

const ELEMENT_STYLE_ID = "molplot-element-defaults";

/**
 * The host's size is the author's (`:where` keeps it overridable). The frame,
 * surface and embed are the element's own layout, so their rules carry real
 * specificity: a page rule such as `molplot-chart { display: block }` or the
 * `.vega-embed { position: relative }` that vega-embed injects must not put
 * the canvas back in flow. In flow, the canvas sizes the surface, the surface
 * is measured, and the chart grows on every resize.
 */
export const ELEMENT_CSS = `
${startupNoticeStyles(light, dark)}
.molplot-chart__editor { width: min(94vw, 90rem); height: 88vh; padding: 0; border: 0; }
.molplot-chart__editor[open] { display: flex; flex-direction: column; }
.molplot-chart__editor > fluent-button { align-self: flex-end; margin: .25rem .5rem; }
.molplot-chart__editor > fluent-button svg {fill:currentColor}
.molplot-chart__editor > iframe { border: 0; flex: 1; width: 100%; }
:where([data-molplot-chart]) {
  display: block;
  box-sizing: border-box;
  /* Preview fills the host. A bare embed with no parent height uses min-height. */
  width: var(--molplot-width, 100%);
  height: 100%;
  min-height: 16rem;
  aspect-ratio: var(--molplot-aspect, auto);
  overflow: hidden;
}
[data-molplot-chart] {
  position: relative;
}
[data-molplot-chart]:fullscreen { background:var(--colorNeutralBackground1); }
[data-molplot-chart] > .molplot-chart__frame {
  position: absolute;
  inset: var(--molplot-pad, 0);
  display: flex;
  flex-direction: column;
  border:var(--strokeWidthThin) solid var(--colorNeutralStroke2);border-radius:var(--borderRadiusLarge);overflow:hidden;
  min-width: 0;
  min-height: 0;
}
[data-molplot-chart] > .molplot-chart__frame > .molplot-chart__header {
  flex: 0 0 40px;
  min-height:0;
  display:grid;
  align-content:center;
  min-width:0;
}
[data-molplot-chart] > .molplot-chart__frame > .molplot-chart__surface {
  position: relative;
  flex: 1 1 0;
  background-color:${publicationPaper};
  color:${getPreset().modes.light.foreground};
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
[data-molplot-chart] .molplot-chart__surface > .molplot-chart__table {
  position: absolute;
  inset: 0;
  overflow: auto;
  background: var(--colorNeutralBackground1);
  color: var(--colorNeutralForeground1);
  font: var(--fontWeightRegular) var(--fontSizeBase200) / var(--lineHeightBase200) var(--fontFamilyBase);
}
[data-molplot-chart] .molplot-chart__table[hidden] { display: none; }
[data-molplot-chart] .molplot-chart__surface > .molplot-chart__notice {
  position: absolute;
  inset: 0;
  pointer-events: auto;
}
[data-molplot-chart] .molplot-chart__notice[hidden] { display: none; }
[data-molplot-chart] .molplot-chart__table:focus-visible { outline: 2px solid var(--colorStrokeFocus2); outline-offset: -2px; }
[data-molplot-chart] .molplot-chart__table table { width: 100%; border-collapse: collapse; }
/* The header already names the figure; the caption is for screen readers. */
[data-molplot-chart] .molplot-chart__table caption {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
[data-molplot-chart] .molplot-chart__table th,
[data-molplot-chart] .molplot-chart__table td {
  padding: 0.375rem 0.75rem;
  border-bottom: 1px solid var(--colorNeutralStroke2);
  text-align: left;
  white-space: nowrap;
}
[data-molplot-chart] .molplot-chart__table thead th {
  position: sticky;
  top: 0;
  background: var(--colorNeutralBackground2);
  font-weight: var(--fontWeightSemibold);
}
[data-molplot-chart] .molplot-chart__table [data-numeric] { text-align: right; font-variant-numeric: tabular-nums; }
[data-molplot-chart] .molplot-chart__table tbody th { font-weight: var(--fontWeightRegular); }
[data-molplot-chart] .molplot-chart__surface > .molplot-chart__embed {
  position: absolute;
  inset: 0;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
`;

function installElementStyles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(ELEMENT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = ELEMENT_STYLE_ID;
  style.textContent = ELEMENT_CSS;
  document.head.appendChild(style);
}

/**
 * Register the `<molplot-chart>` custom element. Idempotent and browser-only:
 * a no-op when there is no `customElements` registry (SSR/Node) or the tag is
 * already defined. The element class is created here, on call, so merely
 * importing this module never evaluates `class extends HTMLElement` — the
 * library stays import-side-effect-free and safe to load in Node.
 */
export function defineMolplotChart(tag = "molplot-chart"): void {
  if (
    typeof customElements === "undefined" ||
    typeof HTMLElement === "undefined"
  )
    return;
  if (customElements.get(tag)) return;
  installElementStyles();

  class MolplotChartElement extends HTMLElement {
    static readonly observedAttributes = [
      "spec",
      "preset",
      "theme",
      "interactive",
      "width",
      "aspect",
      "mode",
      "label",
    ];

    connectedCallback(): void {
      this.setAttribute("data-molplot-chart", "");
      this.style.colorScheme = this.headerTheme();
      // Theme embeds-guard may have stamped a load-failure banner before
      // this element upgraded. Drop it so a working chart is not covered.
      this.removeAttribute("data-molcrafts-embed-error");
      for (const box of Array.from(
        this.querySelectorAll("[data-molcrafts-embed-error-msg]"),
      )) {
        box.remove();
      }
      this.applySizing();
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
      this.mount();
    }

    disconnectedCallback(): void {
      this.themeObserver.disconnect();
      this.teardown();
    }

    attributeChangedCallback(name: string): void {
      if (name === "width" || name === "aspect") this.applySizing();
      if (!this.isConnected || !this.frame) return;
      if (!this.chart) {
        this.teardown();
        this.mount();
        return;
      }
      if (name === "width") return;
      if (name === "mode") {
        this.access.abort();
        this.access = new AbortController();
        this.editor?.close();
        this.remountHeader();
        return;
      }
      if (name === "theme") {
        this.syncTheme();
        return;
      }
      if (name === "label" && this.chart.renderedSpec) {
        this.refreshFacts(this.chart.renderedSpec);
        return;
      }
      if (name !== "spec" && this.authored) {
        void this.chart
          .update(this.chartConfig(this.authored))
          .catch((cause) => this.fail(cause, "update chart"));
        return;
      }
      this.teardown();
      this.mount();
    }

    private remountHeader(): void {
      const header = this.frame?.querySelector<HTMLElement>(
        ".molplot-chart__header",
      );
      const notice = this.frame?.querySelector<HTMLElement>(
        ".molplot-chart__notice",
      );
      if (header && notice) {
        this.header?.destroy();
        this.notice?.destroy();
        this.header = null;
        this.notice = null;
        const next = header.cloneNode(false) as HTMLElement;
        const message = notice.cloneNode(false) as HTMLElement;
        header.replaceWith(next);
        notice.replaceWith(message);
        void this.mountHeader(next, message);
      }
    }

    private mount(): void {
      if (this.chart) return; // already mounted (guard double-connect)
      const frame = document.createElement("div");
      frame.className = "molplot-chart__frame";
      const header = document.createElement("div");
      header.className = "molplot-chart__header";
      const surface = document.createElement("div");
      surface.className = "molplot-chart__surface";
      const embed = document.createElement("div");
      embed.className = "molplot-chart__embed";
      const table = document.createElement("div");
      table.className = "molplot-chart__table";
      table.hidden = true;
      table.tabIndex = 0;
      const notice = document.createElement("div");
      notice.className = "molplot-chart__notice";
      surface.append(embed, table, notice);
      frame.append(header, surface);
      this.append(frame);
      this.frame = frame;
      this.tableHost = table;
      this.showTable = false;
      this.state = { kind: "loading", message: "Drawing the chart…" };

      const parsed = readSpec(this);
      this.facts = parsed.spec
        ? chartFacts(parsed.spec, this.getAttribute("label") ?? undefined)
        : { title: this.getAttribute("label") ?? undefined };
      void this.mountHeader(header, notice);
      if (!parsed.spec) {
        const message =
          parsed.reason === "empty"
            ? "missing Vega-Lite spec (empty JSON script / spec attribute)"
            : "invalid Vega-Lite JSON";
        this.fail(parsed.cause ?? new Error(message), message);
        return;
      }
      this.authored = parsed.spec;
      this.dataset.state = "loading";
      this.chart = new RawChart(embed, this.chartConfig(parsed.spec));
      const chart = this.chart;
      void chart.ready().then(
        () => {
          if (this.chart !== chart) return;
          if (chart.renderedSpec) this.refreshFacts(chart.renderedSpec);
          this.dataset.state = "ready";
          this.setState({ kind: "ready" });
          this.dispatchEvent(
            new CustomEvent("molplot:ready", { bubbles: true, composed: true }),
          );
        },
        (cause: unknown) => {
          if (this.chart === chart) this.fail(cause, "failed to render");
        },
      );
    }

    private access = new AbortController();
    private authored?: VegaLiteSpec;
    private chartConfig(spec: VegaLiteSpec): RawChartConfig {
      return {
        spec,
        preset: (this.getAttribute("preset") as PresetName | null) ?? undefined,
        theme: "light",
        interactive: parseInteractive(this.getAttribute("interactive")),
        aspectRatio: parseAspect(this.getAttribute("aspect")),
      };
    }
    private refreshFacts(spec: VegaLiteSpec): void {
      this.facts = chartFacts(spec, this.getAttribute("label") ?? undefined);
      this.header?.update({
        title: this.facts.title,
        meta: this.facts.meta,
        actions: this.actions(),
      });
      if (this.showTable) this.toggleTable(true);
    }

    private chart: RawChart | null = null;
    private frame: HTMLElement | null = null;
    private tableHost: HTMLElement | null = null;
    private header: MountedPreviewHeader | null = null;
    private editor: HTMLDialogElement | null = null;
    private exportDialog: HTMLDialogElement | null = null;
    private notice: MountedPreviewNotice | null = null;
    private facts: ChartFacts = {};
    private showTable = false;
    private state: PreviewState = { kind: "loading" };
    private readonly onFullscreen = (): void => this.refreshHeader();

    /** `theme="light"|"dark"` pins the header; `auto` follows `.dark`. */
    private headerTheme(): "light" | "dark" {
      const theme = parseTheme(this.getAttribute("theme"));
      return theme === "auto"
        ? document.documentElement.classList.contains("dark")
          ? "dark"
          : "light"
        : theme;
    }

    private applyNativeTheme?: typeof import("./preview_ui").themeChartHost;
    private syncTheme = (): void => {
      const mode = this.headerTheme();
      this.style.colorScheme = mode;
      this.applyNativeTheme?.(this, mode === "dark");
      this.header?.setTheme(mode);
      this.notice?.setTheme(mode);
    };
    private themeObserver = new MutationObserver(this.syncTheme);
    private chooseSource(): void {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const text = await file.text();
          if (!this.isConnected) return;
          const source = this.querySelector('script[type="application/json"]');
          if (source) {
            source.textContent = text;
            this.teardown();
            this.mount();
          } else this.setAttribute("spec", text);
        } catch (error) {
          this.fail(error, "open chart file", `Could not open ${file.name}.`);
        }
      };
      input.click();
    }
    private setState(state: PreviewState): void {
      this.state = state;
      // Actions depend on readiness (export needs a drawn chart).
      this.header?.update({
        actions: this.actions(),
        meta: state.kind === "error" ? undefined : this.facts.meta,
      });
      this.notice?.update(state);
    }

    private fail(cause: unknown, scope: string, message?: string): void {
      const error = reportMolplotError(scope, cause, this);
      if (!message) this.dataset.state = "error";
      this.setState({
        kind: "error",
        message:
          message ?? `Could not display ${this.facts.title ?? "the chart"}.`,
        detail: error.message,
      });
      this.dispatchEvent(
        new CustomEvent("molplot:error", {
          detail: { error },
          bubbles: true,
          composed: true,
        }),
      );
    }

    private async chartCommand(
      operation: string,
      command: () => Promise<void>,
    ) {
      try {
        await command();
        if (this.dataset.state === "ready" && this.state.kind === "error")
          this.setState({ kind: "ready" });
      } catch (cause) {
        this.fail(cause, operation, `Could not ${operation}.`);
      }
    }

    /** The header's actions: view (reset, zoom, fullscreen), inspect (data table), export. */
    private actions(): PreviewAction[] {
      const ready = this.dataset.state === "ready";
      const editable = this.getAttribute("mode") === "edit";
      const full = document.fullscreenElement === this;
      const actions: PreviewAction[] = [
        {
          kind: "button",
          id: "open",
          label: "Open chart file",
          icon: "open",
          group: "edit",
          run: () => this.chooseSource(),
        },
        {
          kind: "button",
          id: "edit",
          label: "Edit figure",
          icon: "style",
          group: "edit",
          disabled: !editable || !ready,
          run: () =>
            void this.chartCommand("open the figure editor", () =>
              this.openEditor(),
            ),
        },
        {
          kind: "button",
          id: "zoom-in",
          label: "Zoom in",
          icon: "zoom-in",
          group: "view",
          shortcut: "+",
          disabled: !ready || this.showTable,
          run: () =>
            void this.chartCommand("zoom in on the chart", async () =>
              this.chart?.zoomBy(0.7),
            ),
        },
        {
          kind: "button",
          id: "zoom-out",
          label: "Zoom out",
          icon: "zoom-out",
          group: "view",
          shortcut: "-",
          disabled: !ready || this.showTable,
          run: () =>
            void this.chartCommand("zoom out of the chart", async () =>
              this.chart?.zoomBy(1 / 0.7),
            ),
        },
        {
          kind: "button",
          id: "fit",
          label: "Reset view",
          icon: "reset-view",
          group: "view",
          shortcut: "f",
          disabled: !ready,
          run: () =>
            void this.chartCommand("reset the chart view", () =>
              this.resetView(),
            ),
        },
        {
          kind: "toggle",
          id: "fullscreen",
          label: full ? "Exit fullscreen" : "Fullscreen",
          icon: full ? "exit-fullscreen" : "fullscreen",
          group: "view",
          disabled: !document.fullscreenEnabled,
          pressed: full,
          onToggle: (next) =>
            void this.chartCommand(
              next ? "enter fullscreen" : "exit fullscreen",
              () =>
                next ? this.requestFullscreen() : document.exitFullscreen(),
            ),
        },
        {
          kind: "toggle",
          id: "table",
          label: "Data table",
          icon: "table",
          group: "inspect",
          disabled: !this.facts.table,
          pressed: this.showTable,
          onToggle: (next) => this.toggleTable(next),
        },
        {
          kind: "button",
          id: "export",
          label: "Export",
          icon: "export",
          group: "inspect",
          disabled: !ready,
          run: () =>
            void this.chartCommand("open image export", () =>
              this.openExport(),
            ),
        },
      ];
      return actions;
    }

    private refreshHeader(): void {
      this.header?.update({ actions: this.actions() });
    }

    /** The MolCrafts preview header. `mode` is explicit; absent is read-only. */
    private async mountHeader(
      host: HTMLElement,
      noticeHost: HTMLElement,
    ): Promise<void> {
      try {
        const [mount, { themeChartHost }] = await Promise.all([
          import("@molcrafts/ui/preview"),
          import("./preview_ui"),
        ]);
        if (this.frame !== host.parentElement) return;
        const mode = this.getAttribute("mode") === "edit" ? "edit" : "readonly";
        this.applyNativeTheme = themeChartHost;
        this.syncTheme();
        this.dataset.mode = mode;
        const options = { theme: this.headerTheme() };
        this.header = mount.mountPreviewHeader(
          host,
          {
            mode,
            product: "MolPlot",
            productMarkUrl,
            title: this.facts.title,
            meta: this.state.kind === "error" ? undefined : this.facts.meta,
            actions: this.actions(),
          },
          options,
        );
        this.notice = mount.mountPreviewNotice(noticeHost, this.state, options);
        document.addEventListener("fullscreenchange", this.onFullscreen);
      } catch (cause) {
        const error = reportMolplotError(
          "failed to mount the header",
          cause,
          this,
        );
        if (this.frame !== host.parentElement) return;
        host.innerHTML = `<img width="20" height="20" alt="MolPlot" title="MolPlot" src="${productMarkUrl}">`;
        noticeHost.innerHTML = startupNotice(
          "Could not load the chart controls.",
          { diagnostic: error.message },
          { status, chevron },
        );
        noticeHost.hidden = false;
      }
    }

    private async resetView(): Promise<void> {
      this.toggleTable(false);
      await this.chart?.resize();
    }

    private toggleTable(show: boolean): void {
      const host = this.tableHost;
      const table = this.facts.table;
      if (!host || !table) return;
      this.showTable = show;
      if (show) renderDataTable(host, table, this.facts.title ?? "Chart data");
      host.hidden = !show;
      this.refreshHeader();
      if (show) host.focus();
    }

    private unobserve?: () => void;

    async figureSession(): Promise<VegaFigureSession> {
      const chart = this.chart;
      if (!chart) throw new Error("Figure has closed.");
      const session = await chart.figureSession(
        this.getAttribute("mode") === "edit" ? "edit" : "readonly",
        this.facts.title ?? "figure",
        this.access.signal,
      );
      if (chart !== this.chart) throw new Error("Figure has closed.");
      this.unobserve ??= session.subscribe(() => {
        if (chart !== this.chart || !chart.renderedSpec) return;
        this.refreshFacts(chart.renderedSpec);
      });
      return session;
    }

    async openEditor(): Promise<void> {
      if (this.getAttribute("mode") !== "edit")
        throw new Error("This figure is read-only.");
      const chart = this.chart;
      const [session, { iconCommand }] = await Promise.all([
        this.figureSession(),
        import("./native-commands"),
      ]);
      if (
        !chart ||
        chart !== this.chart ||
        this.editor ||
        this.getAttribute("mode") !== "edit"
      )
        return;
      if (
        !this.dispatchEvent(
          new CustomEvent("molplot:edit", {
            detail: { session },
            bubbles: true,
            composed: true,
            cancelable: true,
          }),
        )
      )
        return;
      const custom = this.getAttribute("editor-src");
      const base = import.meta.url;
      const url = custom
        ? new URL(custom, document.baseURI)
        : new URL("./workbench/index.html", base);
      url.searchParams.set("embed", "1");
      const dialog = document.createElement("dialog");
      this.editor = dialog;
      dialog.className = "molplot-chart__editor";
      dialog.setAttribute("aria-label", "Figure editor");
      dialog.innerHTML = iconCommand(
        `molplot-close-${++nextCloseId}`,
        "Close editor",
        "closeIcon",
      );
      dialog
        .querySelector("fluent-button")
        ?.addEventListener("click", () => dialog.close());
      const iframe = document.createElement("iframe");
      iframe.title = "MolPlot figure editor";
      let disconnect: (() => void) | undefined;
      iframe.onload = async () => {
        try {
          const [{ serveFigure }, result] = await Promise.all([
            import("./figure_bridge"),
            session.read(),
          ]);
          if (this.editor !== dialog || !iframe.contentWindow) return;
          disconnect?.();
          const channel = new MessageChannel();
          disconnect = serveFigure(channel.port1, session, this.surfaceColor);
          iframe.contentWindow.postMessage(
            { type: "molplot:connect", result },
            url.origin,
            [channel.port2],
          );
        } catch (cause) {
          if (this.editor === dialog) {
            dialog.close();
            this.fail(
              cause,
              "connect editor",
              "Could not connect the figure editor.",
            );
          }
        }
      };
      dialog.addEventListener(
        "close",
        () => {
          disconnect?.();
          dialog.remove();
          if (this.editor === dialog) this.editor = null;
        },
        { once: true },
      );
      iframe.src = url.href;
      dialog.append(iframe);
      this.append(dialog);
      dialog.showModal();
    }

    private surfaceColor = () => publicationPaper;

    private async openExport(): Promise<void> {
      const [mount, { showImageExportDialog }] = await Promise.all([
        import("@molcrafts/ui/preview"),
        import("./image-export/dialog"),
      ]);
      const chart = this.chart;
      if (!chart || !this.frame || this.exportDialog?.open) return;
      this.exportDialog = showImageExportDialog(this.frame, {
        filename: mount.previewFileName(this.facts.title, "png", "chart"),
        capture: async () => ({
          svg: await chart.exportImage("svg"),
          surface: this.surfaceColor(),
        }),
      });
    }

    private teardown(): void {
      this.unobserve?.();
      this.unobserve = undefined;
      this.editor?.close();
      this.editor = null;
      this.exportDialog?.close();
      this.exportDialog = null;
      document.removeEventListener("fullscreenchange", this.onFullscreen);
      this.header?.destroy();
      this.header = null;
      this.notice?.destroy();
      this.notice = null;
      this.chart?.dispose();
      this.chart = null;
      this.frame?.remove();
      this.frame = null;
      this.tableHost = null;
    }

    private applySizing(): void {
      const width = this.getAttribute("width");
      const aspect = this.getAttribute("aspect");
      if (width) this.style.setProperty("--molplot-width", width);
      else this.style.removeProperty("--molplot-width");
      if (aspect) {
        this.style.setProperty("--molplot-aspect", aspect.replace(":", " / "));
      } else {
        this.style.removeProperty("--molplot-aspect");
      }
    }
  }

  customElements.define(tag, MolplotChartElement);
}
