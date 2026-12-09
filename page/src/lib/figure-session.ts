import type { Command, HistoryAction } from "@molcrafts/molplot/semantic";
import { fail } from "../../../core/src/semantic/engine";
import type {
  HostApplyResult,
  HostResult,
  StyleCommand,
  FigureSession as Transport,
} from "./host";

type Edit =
  | Omit<Command, "baseRevision">
  | StyleCommand
  | { type: HistoryAction };
export type FigureOperation =
  | "load"
  | "edit"
  | "ticks"
  | "undo"
  | "redo"
  | "style";
interface Snapshot {
  result: HostResult | null;
  status: "loading" | "live" | "applying" | "error";
}

/**
 * One queue owns one figure's last acknowledged result. Loads and edits run
 * in submission order. Each edit is posted once, using the revision at its
 * turn in the queue. Changing the displayed figure only changes the subscriber.
 */
export class FigureSession {
  private snapshot: Snapshot = { result: null, status: "loading" };
  private listeners = new Set<() => void>();
  private tail = Promise.resolve(true);

  constructor(
    readonly transport: Transport,
    private readonly report: (
      operation: FigureOperation,
      detail: string,
    ) => void,
  ) {}

  read = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(status: Snapshot["status"], result = this.snapshot.result) {
    this.snapshot = { result, status };
    for (const listener of this.listeners) listener();
  }

  private enqueue(kind: FigureOperation, operation: () => Promise<void>) {
    this.tail = this.tail.then(async () => {
      try {
        await operation();
        return true;
      } catch (error) {
        this.publish("error");
        this.report(
          kind,
          error instanceof Error ? error.message : String(error),
        );
        return false;
      }
    });
    return this.tail;
  }

  private async load() {
    this.publish("live", await this.transport.read());
  }

  reload = () => this.enqueue("load", () => this.load());

  apply = async (edit: Edit) =>
    (await this.submit(edit, crypto.randomUUID())).ok;

  submit = async (
    edit: Edit,
    requestId: string,
    observedRevision?: number,
  ): Promise<HostApplyResult> => {
    const kind =
      edit.type === "set"
        ? edit.property === "tickLabels"
          ? "ticks"
          : "edit"
        : edit.type;
    let reply: HostApplyResult | undefined;
    let detail = "The edit could not be applied.";
    await this.enqueue(kind, async () => {
      try {
        const current = this.snapshot.result;
        if (!current) throw new Error("Load the figure before editing it.");
        if (
          observedRevision !== undefined &&
          current.revision !== observedRevision
        ) {
          reply = fail(
            requestId,
            "stale_revision",
            "The observed revision has changed.",
          );
          return;
        }
        this.publish("applying");
        const command =
          edit.type === "style" && edit.source === "custom" && current.style
            ? {
                ...edit,
                rc: { ...current.style.rc, ...edit.rc },
                baseRevision: current.revision,
              }
            : { ...edit, baseRevision: current.revision };
        reply = await this.transport.apply(command, requestId);
        if (reply.ok && reply.result) {
          this.publish("live", reply.result);
          return;
        }
        const error = reply.error;
        if (error?.code === "stale_revision") {
          this.publish("loading", null);
          try {
            await this.load();
          } catch (cause) {
            throw new Error(
              `${error.message}. Refresh failed: ${cause instanceof Error ? cause.message : cause}`,
            );
          }
        }
        throw new Error(error?.message ?? detail);
      } catch (cause) {
        detail = cause instanceof Error ? cause.message : String(cause);
        throw cause;
      }
    });
    return reply ?? fail(requestId, "apply_failed", detail);
  };
}
