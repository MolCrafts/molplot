import { downloadBlob } from "./download";
import { VegaEngine } from "./engines/vega/vega_engine";
import { fail, renderResult } from "./semantic/engine";
import type {
  ApplyResult,
  Command,
  HistoryCommand,
  RenderResult,
} from "./semantic/generated";

export type FigureMode = "readonly" | "edit";
export interface VegaFigureResult extends RenderResult {
  figureId: string;
  script: string;
  readonly: boolean;
  canSave: boolean;
  history: { canUndo: boolean; canRedo: boolean };
  seriesMarks: Record<string, string>;
}

export interface VegaFigureSession {
  id: string;
  name: string;
  formats: readonly ["svg"];
  read(): Promise<VegaFigureResult>;
  apply(
    command: Command | HistoryCommand,
    requestId: string,
  ): Promise<Omit<ApplyResult, "result"> & { result?: VegaFigureResult }>;
  subscribe(listener: () => void): () => void;
  save(revision: number): void | Promise<void>;
  download(format: string, revision: number): void | Promise<void>;
  item(): {
    id: string;
    title: string;
    script: string;
    revision: number;
    thumbnail?: string;
  };
}

/** One owner, with independently scoped observer handles. */
export class VegaFigure {
  private readonly id = crypto.randomUUID();
  private readonly listeners = new Set<() => void>();
  private cached?: RenderResult;
  private generation = 0;
  private closed = false;
  private pending = Promise.resolve();

  constructor(
    private readonly name: string,
    private readonly engine: VegaEngine,
  ) {}

  static async open(
    file: File,
    mode: FigureMode = "edit",
  ): Promise<VegaFigureSession> {
    const spec = JSON.parse(await file.text());
    if (!spec || typeof spec !== "object" || Array.isArray(spec))
      throw new Error("Expected a Vega-Lite object.");
    const owner = new VegaFigure(file.name, await VegaEngine.open(spec));
    const session = owner.observe(mode);
    await session.read();
    return session;
  }

  private publish() {
    this.generation++;
    for (const listener of this.listeners) listener();
  }

  invalidate(content: boolean) {
    this.cached = undefined;
    if (content) this.engine.dataChanged();
    this.publish();
  }

  close() {
    this.closed = true;
    this.invalidate(true);
    this.listeners.clear();
  }

  observe(mode: FigureMode, signal?: AbortSignal): VegaFigureSession {
    const readonly = () => mode !== "edit" || signal?.aborted === true;
    const decorate = (result: RenderResult): VegaFigureResult => ({
      ...result,
      figureId: this.id,
      script: this.name,
      readonly: readonly(),
      canSave: !readonly(),
      history: this.engine.historyState,
      seriesMarks: this.engine.seriesMarks,
    });
    const check = (revision: number) => {
      if (this.closed || revision !== this.engine.revision())
        throw new Error("Figure has changed.");
    };
    return {
      id: this.id,
      name: this.name,
      formats: ["svg"],
      read: async () => {
        for (;;) {
          await this.pending;
          if (this.closed) throw new Error("Figure has closed.");
          if (this.cached) return structuredClone(decorate(this.cached));
          const generation = this.generation;
          const pending = this.pending;
          const result = await renderResult(this.engine, "read");
          if (generation !== this.generation || pending !== this.pending)
            continue;
          this.cached = result;
          return structuredClone(decorate(result));
        }
      },
      apply: (command, requestId) => {
        const copied = structuredClone(command);
        const operation = this.pending.then(async () => {
          if (readonly())
            return fail(requestId, "not_editable", "This figure is read-only.");
          if (this.closed)
            return fail(requestId, "stale_revision", "Figure has closed.");
          const applied = await this.engine.apply(copied, requestId);
          if (!applied.ok || !applied.result)
            return { requestId, ok: false, error: applied.error };
          this.cached = applied.result;
          this.publish();
          return {
            ...applied,
            result: structuredClone(decorate(applied.result)),
          };
        });
        this.pending = operation.then(
          () => {},
          () => {},
        );
        return operation;
      },
      subscribe: (listener) => {
        this.listeners.add(listener);
        return () => {
          this.listeners.delete(listener);
        };
      },
      save: async (revision) => {
        await this.pending;
        check(revision);
        if (readonly()) throw new Error("This figure is read-only.");
        const name = this.name.endsWith(".json")
          ? this.name
          : `${this.name}.json`;
        downloadBlob(
          new Blob([this.engine.source(revision)], {
            type: "application/json",
          }),
          name,
        );
      },
      download: async (format, revision) => {
        await this.pending;
        check(revision);
        if (format !== "svg" || this.cached?.revision !== revision)
          throw new Error("Read the current figure before export.");
        downloadBlob(
          new Blob([this.cached.view.svg], { type: "image/svg+xml" }),
          `${this.name.replace(/\.json$/i, "")}.svg`,
        );
      },
      item: () => ({
        id: this.id,
        title: this.name,
        script: this.name,
        revision: this.engine.revision(),
        thumbnail:
          this.cached &&
          `data:image/svg+xml,${encodeURIComponent(this.cached.view.svg)}`,
      }),
    };
  }
}
