import * as vega from "vega";
import { compile, type TopLevelSpec } from "vega-lite";
import { vegaDefaultLine } from "../../figure_paint";
import {
  checkSetCommand,
  type Engine,
  fail,
  notImplemented,
  ok,
  renderResult,
} from "../../semantic/engine";
import type {
  ApplyResult,
  Command,
  Diagnostics,
  EditState,
  EngineId,
  HistoryCommand,
  Node,
  Scene,
  TraversalEntry,
  View,
} from "../../semantic/generated";
import { normalizeHex } from "../../semantic/hex";

import { materializeData } from "../../vega_data";

type Spec = Record<string, unknown>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function markDict(spec: Spec): {
  type?: string;
  color?: unknown;
  strokeWidth?: unknown;
} {
  const mark = spec.mark;
  if (typeof mark === "string") return { type: mark };
  if (mark && typeof mark === "object")
    return mark as { type?: string; color?: unknown; strokeWidth?: unknown };
  return {};
}

function encoding(spec: Spec): Record<string, Record<string, unknown>> {
  const enc = spec.encoding;
  if (enc && typeof enc === "object")
    return enc as Record<string, Record<string, unknown>>;
  return {};
}

function isFieldChannel(channel: Record<string, unknown> | undefined): boolean {
  return Boolean(channel && typeof channel.field === "string");
}

function titleText(spec: Spec): string | undefined {
  const title = spec.title;
  if (typeof title === "string") return title;
  if (title && typeof title === "object" && "text" in title) {
    const text = (title as { text?: unknown }).text;
    if (typeof text === "string") return text;
  }
  return undefined;
}

function layersOf(spec: Spec): Spec[] {
  const layers = spec.layer;
  if (Array.isArray(layers) && layers.length > 0) {
    return layers.map((layer) => {
      const unit: Spec = {
        ...spec,
        ...(layer as Spec),
        encoding: { ...encoding(spec), ...encoding(layer as Spec) },
      };
      delete unit.layer;
      return unit;
    });
  }
  return [spec];
}

function patchMark(target: Spec, patch: Record<string, unknown>) {
  const mark = target.mark;
  if (typeof mark === "string") target.mark = { type: mark, ...patch };
  else if (mark && typeof mark === "object") {
    target.mark = { ...(mark as object), ...patch };
  } else target.mark = { ...patch };
}

function seriesSpec(spec: Spec, index: number): Spec {
  const layers = spec.layer;
  if (Array.isArray(layers) && layers.length > 0) {
    const layer = layers[index];
    if (!layer || typeof layer !== "object") {
      throw new Error(`no series ${index}`);
    }
    const copy = { ...layer };
    const updated = layers.slice();
    updated[index] = copy;
    spec.layer = updated;
    return copy;
  }
  if (index !== 0) throw new Error(`no series ${index}`);
  return spec;
}

function editedSpec(
  base: Spec,
  { nodeId, component, property, value }: Command,
): Spec {
  const spec = { ...base };
  if (
    nodeId.endsWith("/title") &&
    component === "text" &&
    property === "content"
  ) {
    if (typeof spec.title === "object" && spec.title) {
      spec.title = { ...(spec.title as object), text: value };
    } else {
      spec.title = value;
    }
    return spec;
  }
  const match = nodeId.match(/series\/(\d+)$/);
  if (!match || component !== "stroke") {
    throw new Error(`no setter for ${nodeId} ${component}.${property}`);
  }
  const target = seriesSpec(spec, Number(match[1]));
  if (property === "color") {
    const hex = normalizeHex(value);
    if (!hex) throw new Error("color");
    patchMark(target, { color: hex });
    const enc = encoding(target);
    if (enc.color && enc.color.value !== undefined)
      target.encoding = { ...enc, color: { ...enc.color, value: hex } };
    else if (target !== spec && encoding(spec).color?.value !== undefined) {
      target.encoding = { ...enc, color: { value: hex } };
    }
    return spec;
  }
  if (property === "width") {
    patchMark(target, { strokeWidth: value as number });
    return spec;
  }
  throw new Error(`no setter for stroke.${property}`);
}

export interface MountedVegaView {
  source(): Spec;
  snapshot(): Spec;
  marks(): { type: string; name?: string }[];
  capture(): Promise<string>;
  draw(project: (source: Spec) => Spec): Promise<void>;
}

/**
 * VegaEngine: the Vega-Lite spec is execution authority.
 * The Vega scenegraph is the render tree, never the Scene.
 */
export class VegaEngine implements Engine {
  readonly engineId: EngineId = "vega";
  private spec: Spec;
  private rev = 1;
  private edits: Command[] = [];
  private applying = false;
  private baseline: Spec;
  private cursor = 0;
  private view: vega.View | null = null;
  /** Compiled SVG mark names for units with an unambiguous one-to-one mapping. */
  seriesMarks: Record<string, string> = {};
  private diag: { traversal: TraversalEntry[] } = { traversal: [] };

  constructor(
    spec: Spec,
    private readonly mounted?: MountedVegaView,
  ) {
    this.spec = clone(spec);
    this.baseline = this.spec;
  }

  /** Freeze external datasets at open time. Further edits and saved files use those rows. */
  static async open(spec: Spec): Promise<VegaEngine> {
    return new VegaEngine(await materializeData(spec));
  }

  revision(): number {
    return this.rev;
  }

  reflect(): Scene {
    this.diag = { traversal: [] };
    const root = this.buildFigure(this.mounted?.source() ?? this.spec);
    return { engineId: "vega", root };
  }

  diagnostics(): Diagnostics {
    return this.diag;
  }

  async render(): Promise<View> {
    if (this.mounted) {
      this.mapMarks(this.mounted.source(), this.mounted.marks());
      return { kind: "svg", svg: await this.mounted.capture() };
    }
    const view = await this.ensureView();
    const svg = await view.toSVG();
    return { kind: "svg", svg };
  }

  get historyState() {
    return {
      canUndo: this.cursor > 0,
      canRedo: this.cursor < this.edits.length,
    };
  }

  source(revision: number): string {
    if (revision !== this.rev) throw new Error("Figure has changed.");
    return JSON.stringify(this.mounted?.snapshot() ?? this.spec, null, 2);
  }

  async apply(
    command: Command | HistoryCommand,
    requestId: string,
  ): Promise<ApplyResult> {
    if (this.applying || command.baseRevision !== this.rev)
      return fail(requestId, "stale_revision", "Figure has changed.");
    let steps = this.edits;
    let cursor = this.cursor;
    if (command.type === "set") {
      const err = checkSetCommand(this.reflect(), command, this.rev);
      if (err) return fail(requestId, err.code, err.message);
      steps = [...steps.slice(0, cursor), command];
      cursor++;
    } else {
      if (command.type !== "undo" && command.type !== "redo")
        return notImplemented(requestId, "history");
      cursor += command.type === "undo" ? -1 : 1;
      if (cursor < 0 || cursor > steps.length)
        return fail(requestId, "invalid_value", `Nothing to ${command.type}.`);
    }
    const changes = steps.slice(0, cursor);
    const project = (source: Spec) => changes.reduce(editedSpec, source);
    const candidate = new VegaEngine({});
    this.applying = true;
    try {
      candidate.rev = this.rev + 1;
      if (this.mounted) {
        await this.mounted.draw(project);
        if (command.baseRevision !== this.rev)
          throw new Error("Data changed during edit.");
        candidate.spec = this.mounted.source();
      } else {
        candidate.spec =
          command.type === "set"
            ? editedSpec(this.spec, command)
            : project(this.baseline);
      }
      const result = this.mounted
        ? {
            requestId,
            revision: candidate.rev,
            scene: candidate.reflect(),
            view: await this.render(),
            diagnostics: candidate.diagnostics(),
          }
        : await renderResult(candidate, requestId);
      if (command.baseRevision !== this.rev)
        throw new Error("Data changed during edit.");
      this.view?.finalize();
      this.edits = steps;
      this.cursor = cursor;
      this.spec = candidate.spec;
      this.rev = candidate.rev;
      this.view = candidate.view;
      if (!this.mounted) this.seriesMarks = candidate.seriesMarks;
      this.diag = candidate.diag;
      return ok(requestId, result);
    } catch (e) {
      candidate.view?.finalize();
      if (this.mounted) {
        const committed = this.edits.slice(0, this.cursor);
        await this.mounted.draw((source) =>
          committed.reduce(editedSpec, source),
        );
      }
      return fail(
        requestId,
        command.baseRevision === this.rev ? "apply_failed" : "stale_revision",
        e instanceof Error ? e.message : String(e),
      );
    } finally {
      this.applying = false;
    }
  }

  dataChanged(): void {
    this.rev++;
  }

  private note(
    ref: string,
    status: TraversalEntry["status"],
    nodeId?: string,
    detail?: string,
  ) {
    this.diag.traversal.push({ ref, status, nodeId, detail });
  }

  private buildFigure(spec: Spec): Node {
    this.note("spec:root", "represented", "figure/0");
    if (
      spec.facet ||
      spec.concat ||
      spec.hconcat ||
      spec.vconcat ||
      spec.repeat
    ) {
      this.note("spec:facet", "unsupported", undefined, "facet/concat/repeat");
    }
    const panel = this.buildPanel(spec, "figure/0/panel/0");
    const children: Node[] = [panel];
    const title = titleText(spec);
    if (title !== undefined) {
      children.push(this.buildTitle("figure/0/title", title));
    }
    return {
      id: "figure/0",
      role: "figure",
      label: "Figure",
      children,
      components: {},
      editability: {},
    };
  }

  private buildPanel(spec: Spec, id: string): Node {
    this.note("spec:unit", "represented", id);
    const children: Node[] = [];
    const enc = encoding(spec);
    if (enc.x) {
      children.push(this.buildAxis(id, "x"));
      this.note("spec:encoding.x", "represented", `${id}/axis/x`);
    }
    if (enc.y) {
      children.push(this.buildAxis(id, "y"));
      this.note("spec:encoding.y", "represented", `${id}/axis/y`);
    }
    const units = layersOf(spec);
    units.forEach((unit, i) => {
      children.push(this.buildSeries(unit, `${id}/series/${i}`, i));
    });
    if (isFieldChannel(enc.color) && enc.color.legend !== null) {
      const legendId = `${id}/legend`;
      this.note("spec:legend", "represented", legendId);
      children.push({
        id: legendId,
        role: "legend",
        label: "Legend",
        children: [],
        components: {},
        editability: {},
      });
    }
    return {
      id,
      role: "panel",
      label: "Panel",
      children,
      components: {},
      editability: {},
    };
  }

  private buildAxis(panelId: string, which: "x" | "y"): Node {
    return {
      id: `${panelId}/axis/${which}`,
      role: "axis",
      label: `${which} axis`,
      children: [],
      components: {},
      editability: {},
    };
  }

  private buildTitle(id: string, content: string): Node {
    this.note("spec:title", "represented", id);
    return {
      id,
      role: "title",
      label: "Title",
      children: [],
      components: { text: { content } },
      editability: { text: { content: "editable" } },
    };
  }

  private buildSeries(unit: Spec, id: string, index: number): Node {
    this.note(`spec:layer:${index}`, "represented", id, markDict(unit).type);
    const enc = encoding(unit);
    const mark = markDict(unit);
    const colorField = isFieldChannel(enc.color);
    const colorValue =
      typeof mark.color === "string"
        ? normalizeHex(mark.color)
        : typeof enc.color?.value === "string"
          ? normalizeHex(enc.color.value)
          : vegaDefaultLine;
    const width =
      typeof mark.strokeWidth === "number" ? mark.strokeWidth : undefined;
    const colorState: EditState = colorField ? "readonly" : "editable";
    // The single-series chart builder fixes a one-entry colour domain.
    // Its constant width controls exactly that line.
    const domain = (enc.color?.scale as { domain?: unknown } | undefined)
      ?.domain;
    const oneSeries = Array.isArray(domain) && domain.length === 1;
    const widthState: EditState =
      !enc.strokeWidth && (!colorField || oneSeries) ? "editable" : "readonly";
    const editability: Node["editability"] = {
      stroke: {
        color: colorState,
        width: widthState,
        opacity: "readonly",
        dash: "readonly",
      },
    };
    return {
      id,
      role: "series",
      label: typeof unit.name === "string" ? unit.name : `Series ${index}`,
      children: [],
      components: {
        stroke: { color: colorValue ?? undefined, width },
      },
      editability,
    };
  }

  private mapMarks(
    source: Spec,
    marks: { type: string; name?: string }[],
  ): void {
    const units = layersOf(source);
    this.seriesMarks = {};
    if (
      units.length === marks.length &&
      marks.every(
        (mark, i) =>
          mark.type === "line" &&
          markDict(units[i]).type === "line" &&
          mark.name,
      )
    ) {
      this.seriesMarks = Object.fromEntries(
        marks.map((mark, i) => [
          `figure/0/panel/0/series/${i}`,
          mark.name as string,
        ]),
      );
    }
  }

  private async ensureView(): Promise<vega.View> {
    if (this.view) return this.view;
    const vg = compile(this.spec as unknown as TopLevelSpec).spec;
    this.mapMarks(this.spec, vg.marks ?? []);
    const runtime = vega.parse(vg);
    const view = new vega.View(runtime, { renderer: "none" });
    await view.runAsync();
    this.view = view;
    return view;
  }
}
