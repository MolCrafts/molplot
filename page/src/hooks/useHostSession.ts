import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type FigureOperation, FigureSession } from "@/lib/figure-session";
import {
  type ExportFormat,
  type FigureCommandRequest,
  type FigureItem,
  fetchFigures,
  hostedFigure,
  openExample,
  type FigureSession as Transport,
} from "@/lib/host";
import { scriptStem } from "@/lib/scene";
import type { VegaFigureSession } from "../../../core/src/figure_session";
import { fail } from "../../../core/src/semantic/engine";

const emptySnapshot = { result: null, status: "live" } as const;
const readEmpty = () => emptySnapshot;
const subscribeEmpty = () => () => {};

export function useHostSession(initialFigure?: VegaFigureSession) {
  const localOnly =
    !!initialFigure || new URLSearchParams(location.search).has("local");
  const [hostReadonly, setHostReadonly] = useState(false);
  const [files, setFiles] = useState<VegaFigureSession[]>(
    initialFigure ? [initialFigure] : [],
  );
  const [fileError, setFileError] = useState<{
    message: string;
    detail: string;
  } | null>(null);

  const sessions = useRef(new Map<string, FigureSession>());
  const [figures, setFigures] = useState<FigureItem[]>([]);
  const [figureId, selectFigure] = useState<string | null>(
    initialFigure?.id ?? null,
  );
  const [catalogLoading, setCatalogLoading] = useState(!localOnly);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [failures, setFailures] = useState<
    { id: string; title: string; operation: FigureOperation; detail: string }[]
  >([]);

  const [exampleError, setExampleError] = useState<string | null>(null);
  const [catalogRequest, requestCatalog] = useState<{ select?: string }>({});
  const reconnect = () => requestCatalog({});

  const selected = useRef(figureId);
  selected.current = figureId;
  const register = useCallback(
    (id: string, title: string, transport: Transport) => {
      const existing = sessions.current.get(id);
      if (existing) return existing;
      const created = new FigureSession(transport, (operation, detail) =>
        setFailures((previous) =>
          previous.some(
            (f) =>
              f.id === id && f.operation === operation && f.detail === detail,
          )
            ? previous
            : [...previous, { id, title, operation, detail }],
        ),
      );
      sessions.current.set(id, created);
      return created;
    },
    [],
  );
  const local = files.find((f) => f.id === figureId);
  useEffect(() => {
    if (!local) return;
    const queue = register(local.id, local.name, local);
    const unsubscribe = local.subscribe(() => void queue.reload());
    return unsubscribe;
  }, [local, register]);
  useEffect(() => {
    if (localOnly) return;
    let requested = catalogRequest.select;
    let disposed = false;
    let timer: number;
    async function refresh() {
      try {
        const catalog = await fetchFigures();
        if (disposed) return;
        setHostReadonly(catalog.readonly === true);
        for (const { id, title, revision } of catalog.figures) {
          const queue = register(id, title, hostedFigure(id));
          const snapshot = queue.read();
          if (
            id === selected.current &&
            snapshot.result &&
            // An error may leave the shown figure behind the host: retry it.
            (snapshot.status === "error" ||
              (snapshot.status === "live" &&
                revision > snapshot.result.revision))
          )
            await queue.reload();
        }
        for (const id of sessions.current.keys()) {
          if (
            !files.some((f) => f.id === id) &&
            !catalog.figures.some((figure) => figure.id === id)
          )
            sessions.current.delete(id);
        }
        setFigures((previous) =>
          previous.length === catalog.figures.length &&
          previous.every(
            (item, index) =>
              item.id === catalog.figures[index].id &&
              item.revision === catalog.figures[index].revision &&
              item.title === catalog.figures[index].title,
          )
            ? previous
            : catalog.figures,
        );
        const next = requested;
        requested = undefined;
        selectFigure(
          (current) =>
            next ??
            (files.some((f) => f.id === current) ||
            catalog.figures.some((f) => f.id === current)
              ? current
              : (catalog.figures[0]?.id ?? null)),
        );
        setCatalogError(null);
        timer = window.setTimeout(refresh, 1500);
      } catch (error) {
        if (!disposed)
          setCatalogError(
            error instanceof Error ? error.message : String(error),
          );
      } finally {
        if (!disposed) {
          setCatalogLoading(false);
        }
      }
    }
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [catalogRequest, files, localOnly, register]);

  const active = local
    ? register(local.id, local.name, local)
    : figureId && !catalogError
      ? sessions.current.get(figureId)
      : undefined;
  const snapshot = useSyncExternalStore(
    active?.subscribe ?? subscribeEmpty,
    active?.read ?? readEmpty,
  );
  useEffect(() => {
    if (active) void active.reload();
  }, [active]);
  const readonly =
    hostReadonly ||
    snapshot.result?.readonly === true ||
    new URLSearchParams(location.search).get("mode") === "readonly";
  const applyRequest = useCallback(
    (request: FigureCommandRequest) => {
      if (readonly)
        return Promise.resolve(
          fail(
            request.requestId,
            "not_editable",
            "This workbench is read-only.",
          ),
        );
      if (!active || request.figureId !== figureId)
        return Promise.resolve(
          fail(
            request.requestId,
            "stale_revision",
            "The observed figure has changed.",
          ),
        );
      return active.submit(
        request.command,
        request.requestId,
        request.command.baseRevision,
      );
    },
    [active, figureId, readonly],
  );
  const fileOperation = async (
    message: string,
    op: () => void | Promise<void>,
  ): Promise<void> => {
    try {
      await op();
      setFileError(null);
    } catch (e) {
      setFileError({
        message,
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  };
  const result = snapshot.result;
  const title =
    local?.name ??
    figures.find((item) => item.id === figureId)?.title ??
    "the figure";
  const recover = async (id: string) => {
    if (await sessions.current.get(id)?.reload())
      setFailures((previous) =>
        previous.filter((failure) => failure.id !== id),
      );
  };
  return {
    ...snapshot,
    readonly,
    applyRequest,
    localOnly,
    fileError,

    openFile: (file: File) =>
      fileOperation(`Could not open ${file.name}.`, async () => {
        const { VegaFigure } = await import("../../../core/src/figure_session");
        const next = await VegaFigure.open(
          file,
          readonly ? "readonly" : "edit",
        );
        setFiles((previous) => [...previous, next]);
        selectFigure(next.id);
      }),
    download: (format: ExportFormat) =>
      active &&
      result &&
      fileOperation(
        `Could not export ${title} as ${format.toUpperCase()}.`,
        () =>
          active.transport.download(
            format,
            active.read().result?.revision ?? result.revision,
            scriptStem(result.script),
          ),
      ),
    save:
      !readonly && result?.canSave && active
        ? () =>
            fileOperation(`Could not save ${title}.`, () =>
              active.transport.save(
                active.read().result?.revision ?? result.revision,
                scriptStem(result.script),
              ),
            )
        : undefined,
    status: catalogLoading ? ("loading" as const) : snapshot.status,
    figures: [...figures, ...files.map((f) => f.item())],
    figureId,
    selectFigure: (id: string) => {
      if (
        id === figureId &&
        (snapshot.status === "error" ||
          failures.some((failure) => failure.id === id))
      )
        void recover(id);
      else selectFigure(id);
    },
    active,
    failures,
    catalogError: local ? null : catalogError,
    reconnect,
    exampleError,
    showExample: async () => {
      try {
        const example = await openExample();
        setExampleError(null);
        requestCatalog({ select: example.id });
      } catch (error) {
        setExampleError(error instanceof Error ? error.message : String(error));
      }
    },
    dismissFailure: (failure: (typeof failures)[number]) =>
      setFailures((previous) => previous.filter((item) => item !== failure)),
    dismissFileError: () => setFileError(null),
    dismissExampleError: () => setExampleError(null),
  };
}
