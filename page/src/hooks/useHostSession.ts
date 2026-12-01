import type { Command, HistoryAction } from "@molcrafts/molplot/semantic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  EXPORT_FORMATS,
  type ExportFormat,
  type FigureCommandRequest,
  type FigureItem,
  type FigureSession,
  fetchFigures,
  type HostApplyResult,
  type HostResult,
  hostedFigure,
  type StyleCommand,
} from "@/lib/host";
import { scriptStem } from "@/lib/scene";
import type { VegaFigureSession } from "../../../core/src/figure_session";
import { fail } from "../../../core/src/semantic/engine";

export type HostStatus = "loading" | "live" | "applying" | "error";

export function useHostSession(initialFigure?: VegaFigureSession) {
  const [status, setStatus] = useState<HostStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HostResult | null>(null);
  const [localFigures, setLocalFigures] = useState<VegaFigureSession[]>(
    initialFigure ? [initialFigure] : [],
  );
  const [figures, setFigures] = useState<FigureItem[]>([]);
  const [figureId, setFigureId] = useState<string | null>(
    initialFigure?.id ?? null,
  );
  const local = localFigures.find((figure) => figure.id === figureId);
  const active = useMemo<FigureSession | null>(
    () => local ?? (figureId ? hostedFigure(figureId) : null),
    [local, figureId],
  );
  const [hostReadonly, setHostReadonly] = useState(false);
  const readonly =
    hostReadonly ||
    result?.readonly === true ||
    new URLSearchParams(window.location.search).get("mode") === "readonly";
  const localOnly =
    !!initialFigure || new URLSearchParams(window.location.search).has("local");
  const generation = useRef(0);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(result);
  latest.current = result;

  // Catalog refreshes never replace an in-progress edit or change the active figure.
  useEffect(() => {
    if (localOnly) return;
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      const ticket = generation.current;
      try {
        const catalog = await fetchFigures();
        if (disposed) return;
        setHostReadonly(catalog.readonly === true);
        setFigures((current) =>
          JSON.stringify(current) === JSON.stringify(catalog.figures)
            ? current
            : catalog.figures,
        );
        setFigureId((current) =>
          localFigures.some((item) => item.id === current) ||
          catalog.figures.some((item) => item.id === current)
            ? current
            : (catalog.figures[0]?.id ?? null),
        );
        const current = latest.current;
        const listed = catalog.figures.find(
          (entry) => entry.id === current?.figureId,
        );
        if (
          current &&
          listed &&
          listed.revision > current.revision &&
          ticket === generation.current
        ) {
          const next = await hostedFigure(listed.id).read();
          if (
            !disposed &&
            ticket === generation.current &&
            latest.current?.figureId === listed.id &&
            next.revision > latest.current.revision
          ) {
            latest.current = next;
            setResult(next);
          }
        }
        if (!catalog.figures.length && !localFigures.length) setStatus("live");
      } catch (err) {
        if (
          !disposed &&
          !localFigures.some((figure) => figure.id === latest.current?.figureId)
        ) {
          setError(err instanceof Error ? err.message : String(err));
          if (!latest.current) setStatus("error");
        }
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 1500);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [localOnly, localFigures]);

  const reload = useCallback(async () => {
    const ticket = ++generation.current;
    serial.current = Promise.resolve();
    latest.current = null;
    setResult(null);
    setError(null);
    if (!active) {
      setStatus("live");
      return;
    }
    setStatus("loading");
    try {
      const next = await active.read();
      if (ticket !== generation.current) return;
      setResult(next);
      setStatus("live");
    } catch (err) {
      if (ticket !== generation.current) return;
      setStatus("error");
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [active]);

  useEffect(() => {
    void reload();
    return () => {
      generation.current++;
    };
  }, [reload]);

  const uiEdits = useRef({ ticket: -1, first: -1, last: -1 });
  useEffect(() => {
    if (!local) return;
    let live = true;
    let change = 0;
    const unsubscribe = local.subscribe(async () => {
      const ticket = ++change;
      try {
        const next = await local.read();
        if (
          !live ||
          ticket !== change ||
          (latest.current && latest.current.figureId !== local.id)
        )
          return;
        if (!latest.current || latest.current.revision <= next.revision) {
          latest.current = next;
          setResult(next);
        }
      } catch (cause) {
        if (live) {
          setError(cause instanceof Error ? cause.message : String(cause));
          setStatus("error");
        }
      }
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [local]);

  const applyRequest = useCallback(
    (
      { command, figureId: target, requestId }: FigureCommandRequest,
      fromUI = false,
    ): Promise<HostApplyResult> => {
      const ticket = generation.current;
      const stale = () =>
        fail(
          requestId,
          "stale_revision",
          "The observed figure or revision has changed.",
        );
      if (readonly)
        return Promise.resolve(
          fail(requestId, "not_editable", "This workbench is read-only."),
        );
      if (!active || target !== figureId || latest.current?.figureId !== target)
        return Promise.resolve(stale());
      const operation = serial.current.then(async () => {
        const current = latest.current;
        if (
          ticket !== generation.current ||
          !current ||
          current.figureId !== target
        )
          return stale();
        const previous = uiEdits.current;
        const followsOwnEdits =
          fromUI &&
          previous.ticket === ticket &&
          previous.last === current.revision &&
          command.baseRevision >= previous.first &&
          command.baseRevision <= previous.last;
        if (current.revision !== command.baseRevision && !followsOwnEdits)
          return stale();
        setStatus("applying");
        try {
          const payload = await active.apply(
            { ...command, baseRevision: current.revision },
            requestId,
          );
          if (ticket !== generation.current) return payload;
          if (!payload.ok || !payload.result) {
            setError(payload.error?.message ?? "Could not apply change.");
            setStatus("error");
            return payload;
          }
          const next = {
            ...payload.result,
            script: payload.result.script ?? payload.script ?? current.script,
          };
          uiEdits.current = {
            ticket: fromUI ? ticket : -1,
            first: followsOwnEdits ? previous.first : current.revision,
            last: next.revision,
          };
          if (!latest.current || next.revision >= latest.current.revision) {
            latest.current = next;
            setResult(next);
          }
          setStatus("live");
          setError(null);
          return payload;
        } catch (cause) {
          const message =
            cause instanceof Error ? cause.message : String(cause);
          if (ticket === generation.current) {
            setError(message);
            setStatus("error");
          }
          return fail(requestId, "apply_failed", message);
        }
      });
      serial.current = operation;
      return operation;
    },
    [active, figureId, readonly],
  );

  const submit = async (
    command:
      | Omit<Command, "baseRevision">
      | StyleCommand
      | { type: HistoryAction },
  ) => {
    if (!result || !figureId) return false;
    const reply = await applyRequest(
      {
        command: { ...command, baseRevision: result.revision },
        figureId,
        requestId: crypto.randomUUID(),
      },
      true,
    );
    return reply.ok;
  };

  const selectFigure = useCallback(
    (id: string) => {
      // Invalidate old responses before React renders the next selected figure.
      if (id !== figureId) {
        generation.current++;
        latest.current = null;
        setResult(null);
        setFigureId(id);
      }
    },
    [figureId],
  );

  const openFile = async (file: File) => {
    try {
      const { VegaFigure } = await import("../../../core/src/figure_session");
      const opened = await VegaFigure.open(
        file,
        readonly ? "readonly" : "edit",
      );
      setLocalFigures((current) => [...current, opened]);
      selectFigure(opened.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setStatus("error");
    }
  };

  const download = async (fmt: ExportFormat) => {
    const ticket = generation.current;
    try {
      if (result)
        await active?.download(fmt, result.revision, scriptStem(result.script));
    } catch (cause) {
      if (ticket === generation.current)
        setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return {
    readonly,
    applyRequest,
    save:
      !readonly && active && result?.canSave
        ? async () => {
            const ticket = generation.current;
            try {
              await active.save(result.revision, scriptStem(result.script));
            } catch (cause) {
              if (generation.current === ticket)
                setError(
                  cause instanceof Error ? cause.message : String(cause),
                );
            }
          }
        : undefined,
    openFile,
    download,
    formats: active?.formats ?? EXPORT_FORMATS,
    status,
    error,
    result,
    figures: [...figures, ...localFigures.map((figure) => figure.item())],
    figureId,
    selectFigure,
    reload,
    apply: submit,
    applyStyle: submit,
  };
}
