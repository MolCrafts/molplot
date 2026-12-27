import type {
  ApplyResult,
  BBox,
  Command,
  EngineId,
  HistoryCommand,
  Node,
  RenderResult,
} from "@molcrafts/molplot/semantic";
import { downloadBlob } from "../../../core/src/download";

export type ExportFormat = "pdf" | "svg" | "png";

export const EXPORT_FORMATS: readonly ExportFormat[] = ["pdf", "svg", "png"];

interface PathPoint {
  x: number;
  y: number;
}

interface DatasetColumn {
  name: string;
  values: number[];
}

interface Dataset {
  nodeId: string;
  label: string;
  columns: DatasetColumn[];
}

interface StyleItem {
  id: string;
  label: string;
}

export interface StyleSource {
  id: string;
  label: string;
  available: boolean;
  hint: string | null;
  styles: StyleItem[];
}

export interface CustomRc {
  figureWidth: number;
  figureHeight: number;
  dpi: number;
  figureFace: string;
  axesFace: string;
  axesEdge: string;
  axesLineWidth: number;
  grid: boolean;
  titleSize: number;
  labelSize: number;
  labelColor: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  fontStyle: string;
  textColor: string;
  usetex: boolean;
  lineWidth: number;
  lineStyle: string;
  markerSize: number;
  tickSize: number;
  tickDirection: string;
  tickColor: string;
  gridColor: string;
  gridStyle: string;
  gridWidth: number;
  gridAlpha: number;
  legendSize: number;
  legendFrame: boolean;
  cmap: string;
  savefigBbox: string;
  palette: string[];
}

export interface StyleState {
  current: { source: string; name: string };
  sources: StyleSource[];
  rc: CustomRc;
  latex: { available: boolean; hint: string | null };
}

export interface StyleCommand {
  type: "style";
  baseRevision?: number;
  source: string;
  name: string;
  rc?: Partial<CustomRc>;
  /** False discards property edits (Restore). Presets keep them. */
  keepEdits?: boolean;
}

export interface FigureItem {
  thumbnail?: string;
  id: string;
  title: string;
  revision: number;
}

interface FigureCatalog {
  readonly?: boolean;
  figures: FigureItem[];
}

export async function openExample() {
  const response = await fetch("/api/example", { method: "POST" });
  if (!response.ok) throw new Error(`Open example: HTTP ${response.status}`);
  return (await response.json()) as FigureItem;
}
export async function fetchFigures(): Promise<FigureCatalog> {
  const response = await fetch("/api/figures");
  if (!response.ok) throw new Error(`figures ${response.status}`);
  return response.json();
}

export interface HostResult extends RenderResult {
  figureId: string;
  script: string | null;
  figureDpi?: Record<string, number>;
  figureCount?: number;
  canSave?: boolean;
  readonly?: boolean;
  history?: { canUndo: boolean; canRedo: boolean };
  /** Background behind a mounted report’s transparent Vega SVG. */
  surfaceColor?: string;
  seriesMarks?: Record<string, string>;
  paths?: Record<string, PathPoint[]>;
  /** Extra click targets per node, figure fraction (tick labels of an axis). */
  hitBoxes?: Record<string, BBox[]>;
  datasets?: Dataset[];
  /** Where each data-table row is drawn, figure fraction; null: nowhere. */
  datumPoints?: Record<string, (PathPoint | null)[]>;
  style?: StyleState;
}

export interface FigureCommandRequest {
  requestId: string;
  figureId: string;
  command: Command | HistoryCommand | (StyleCommand & { baseRevision: number });
}

export interface FigureSelection {
  figureId: string;
  revision: number;
  engineId: EngineId;
  readonly: boolean;
  path: Pick<Node, "id" | "role" | "label">[];
  node: Pick<
    Node,
    "id" | "role" | "label" | "components" | "editability"
  > | null;
}

export interface WorkbenchObserver {
  getSelection(): FigureSelection | null;
  apply(request: FigureCommandRequest): Promise<HostApplyResult>;
}

declare global {
  interface Window {
    molplot?: WorkbenchObserver;
  }
}

export interface FigureSession {
  save(revision: number, stem: string): void | Promise<void>;
  formats: readonly ExportFormat[];
  read(): Promise<HostResult>;
  apply(
    command: Command | StyleCommand | HistoryCommand,
    requestId: string,
  ): Promise<HostApplyResult>;
  download(
    fmt: ExportFormat,
    revision: number,
    stem: string,
  ): void | Promise<void>;
}

export function hostedFigure(figureId: string): FigureSession {
  return {
    formats: EXPORT_FORMATS,
    save(revision, stem) {
      const query = new URLSearchParams({
        figure: figureId,
        r: String(revision),
      });
      return downloadHostFile(`/api/source?${query}`, `${stem}.molplot.json`);
    },
    read: () => fetchResult(figureId),
    apply: (command, requestId) => postCommand(command, requestId, figureId),
    download: (fmt, revision) =>
      downloadHostFile(exportUrl(fmt, revision, true, figureId)),
  };
}

export interface HostApplyResult extends Omit<ApplyResult, "result"> {
  script?: string;
  result?: HostResult;
}

export function exportUrl(
  fmt: ExportFormat,
  revision: number,
  download: boolean,
  figureId: string,
): string {
  const query = new URLSearchParams({ r: String(revision), figure: figureId });
  if (download) query.set("download", "true");
  return `/api/export/${fmt}?${query}`;
}

export async function fetchResult(figureId: string): Promise<HostResult> {
  const response = await fetch(
    `/api/result?${new URLSearchParams({ figure: figureId })}`,
  );
  if (!response.ok) {
    throw new Error(`result ${response.status}`);
  }
  return (await response.json()) as HostResult;
}

export async function postCommand(
  command: Command | StyleCommand | HistoryCommand,
  requestId: string,
  figureId: string,
): Promise<HostApplyResult> {
  const response = await fetch("/api/commands", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requestId,
      command,
      figureId,
    }),
  });
  if (!response.ok) {
    throw new Error(`commands ${response.status}`);
  }
  return (await response.json()) as HostApplyResult;
}

async function downloadHostFile(url: string, filename?: string) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`${response.status} ${response.statusText}`);
  const name =
    filename ??
    response.headers
      .get("Content-Disposition")
      ?.match(/filename="([^"]+)"/i)?.[1];
  if (!name) throw new Error("The host did not name the exported figure.");
  downloadBlob(await response.blob(), name);
}
