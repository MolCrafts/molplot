import type { VegaFigureResult, VegaFigureSession } from "./figure_session";

type Edit = Parameters<VegaFigureSession["apply"]>[0];
type Call =
  | { method: "read" }
  | { method: "apply"; command: Edit; requestId: string }
  | { method: "save"; revision: number }
  | { method: "download"; revision: number; format: string };

export function serveFigure(
  port: MessagePort,
  session: VegaFigureSession,
  surfaceColor: () => string,
): () => void {
  const unsubscribe = session.subscribe(() =>
    port.postMessage({ changed: true }),
  );
  port.onmessage = async ({ data }: MessageEvent<Call & { id: number }>) => {
    try {
      let value: unknown;
      switch (data.method) {
        case "read":
          value = { ...(await session.read()), surfaceColor: surfaceColor() };
          break;
        case "apply": {
          const reply = await session.apply(data.command, data.requestId);
          value = reply.result
            ? {
                ...reply,
                result: { ...reply.result, surfaceColor: surfaceColor() },
              }
            : reply;
          break;
        }
        case "save":
          await session.save(data.revision);
          break;
        case "download":
          await session.download(data.format, data.revision);
          break;
        default:
          throw new Error("Unknown figure operation.");
      }
      port.postMessage({ id: data.id, value });
    } catch (cause) {
      port.postMessage({
        id: data.id,
        error: cause instanceof Error ? cause.message : String(cause),
      });
    }
  };
  return () => {
    unsubscribe();
    port.close();
  };
}

export function remoteFigure(
  port: MessagePort,
  initial: VegaFigureResult,
): VegaFigureSession {
  let result = initial;
  let sequence = 0;
  const listeners = new Set<() => void>();
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (cause: Error) => void }
  >();
  port.onmessage = ({ data }) => {
    if (data.changed) {
      for (const listener of listeners) listener();
      return;
    }
    const call = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) call?.reject(new Error(data.error));
    else call?.resolve(data.value);
  };
  const call = <T>(op: Call): Promise<T> =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve: (value) => resolve(value as T), reject });
      port.postMessage({ ...op, id });
    });
  return {
    id: initial.figureId,
    name: initial.script,
    formats: ["svg"],
    async read() {
      result = await call<VegaFigureResult>({ method: "read" });
      return result;
    },
    apply: (command, requestId) =>
      call({ method: "apply", command, requestId }),
    save: (revision) => call<void>({ method: "save", revision }),
    download: (format, revision) =>
      call<void>({ method: "download", format, revision }),
    item: () => ({
      id: initial.figureId,
      title: initial.script,
      script: initial.script,
      revision: result.revision,
      thumbnail: `data:image/svg+xml,${encodeURIComponent(result.view.svg)}`,
    }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
