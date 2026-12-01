import type {
  ApplyResult,
  Command,
  EngineId,
  HistoryCommand,
  Node,
  RenderResult,
} from "@molcrafts/molplot/semantic";
import {
  downloadBlob,
  downloadUrl,
} from "@molcrafts/ui-web-components/save-file";

export type ExportFormat = "pdf" | "svg" | "png";

export const EXPORT_FORMATS: readonly ExportFormat[] = ["pdf", "svg", "png"];

export interface PathPoint {
  x: number;
  y: number;
}

export interface DatasetColumn {
  name: string;
  values: number[];
}

export interface Dataset {
  nodeId: string;
  label: string;
  columns: DatasetColumn[];
}

export interface StyleItem {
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
  latex?: { available: boolean; hint: string | null };
}

export interface StyleCommand {
  type: "style";
  baseRevision?: number;
  source: string;
  name: string;
  rc?: CustomRc;
}

export interface FigureItem {
  thumbnail?: string;
  id: string;
  title: string;
  script: string;
  revision: number;
}

export interface FigureCatalog {
  instanceId: string;
  readonly?: boolean;
  revision: number;
  figures: FigureItem[];
}

export async function fetchFigures(): Promise<FigureCatalog> {
  const response = await fetch("/api/figures");
  if (!response.ok) throw new Error(`figures ${response.status}`);
  return response.json();
}

export interface HostResult extends RenderResult {
  figureId?: string;
  script?: string;
  figureCount?: number;
  canSave?: boolean;
  readonly?: boolean;
  history?: { canUndo: boolean; canRedo: boolean };
  seriesMarks?: Record<string, string>;
  paths?: Record<string, PathPoint[]>;
  datasets?: Dataset[];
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
    async save(revision, stem) {
      const query = new URLSearchParams({
        figure: figureId,
        r: String(revision),
      });
      const response = await fetch(`/api/source?${query}`);
      if (!response.ok) throw new Error(`Save figure: ${response.status}`);
      downloadBlob(await response.blob(), `${stem}.molplot.json`);
    },
    read: () => fetchResult("result", figureId),
    apply: (command, requestId) =>
      postHostCommand(command, requestId, figureId),
    download: (fmt, revision, stem) =>
      downloadExport(fmt, revision, stem, figureId),
  };
}

export interface HostApplyResult extends Omit<ApplyResult, "result"> {
  script?: string;
  result?: HostResult;
}

export function resultUrl(requestId = "result", figureId?: string): string {
  const query = new URLSearchParams({ requestId });
  if (figureId) query.set("figure", figureId);
  return `/api/result?${query}`;
}

export function commandsUrl(): string {
  return "/api/commands";
}

export function exportUrl(
  fmt: ExportFormat,
  revision: number,
  download = false,
  figureId?: string,
): string {
  const query = new URLSearchParams({ r: String(revision) });
  if (figureId) query.set("figure", figureId);
  if (download) query.set("download", "true");
  return `/api/export/${fmt}?${query}`;
}

export async function fetchResult(
  requestId = "result",
  figureId?: string,
): Promise<HostResult> {
  const response = await fetch(resultUrl(requestId, figureId));
  if (!response.ok) {
    throw new Error(`result ${response.status}`);
  }
  return (await response.json()) as HostResult;
}

async function postHostCommand(
  command: Command | StyleCommand | HistoryCommand,
  requestId: string,
  figureId?: string,
): Promise<HostApplyResult> {
  const response = await fetch(commandsUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requestId,
      command,
      ...(figureId ? { figureId } : {}),
    }),
  });
  if (!response.ok) {
    throw new Error(`commands ${response.status}`);
  }
  return (await response.json()) as HostApplyResult;
}

export function downloadExport(
  fmt: ExportFormat,
  revision: number,
  stem: string,
  figureId?: string,
): void {
  downloadUrl(exportUrl(fmt, revision, true, figureId), `${stem}.${fmt}`);
}
