import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { act, StrictMode } from "react";
import { useHostSession } from "@/hooks/useHostSession";
import { fetchFigures, fetchResult, postCommand } from "@/lib/host";
import { mount } from "./dom";
import { figure } from "./fixtures";

rs.mock("@/lib/host", () => ({
  hostedFigure: (id: string) => ({
    read: () => fetchResult(id),
    apply: (command: Parameters<typeof postCommand>[0], requestId: string) =>
      postCommand(command, requestId, id),
  }),
  fetchFigures: rs.fn(),
  fetchResult: rs.fn(),
  postCommand: rs.fn(),
}));

let view: ReturnType<typeof mount>;
let session: ReturnType<typeof useHostSession>;
const command = {
  type: "set",
  nodeId: "figure/0",
  component: "layout",
  property: "width",
  value: 5,
} as const;
const style = { type: "style", source: "custom", name: "custom" } as const;
const result = (revision: number) => ({ ...figure(), revision });
function Harness() {
  session = useHostSession();
  return null;
}

beforeEach(() => {
  rs.resetAllMocks();
  rs.mocked(fetchFigures).mockResolvedValue({
    figures: [{ id: "figure", title: "Example", revision: 1 }],
  });
  rs.mocked(fetchResult).mockResolvedValue(result(1));
  view = mount();
});
afterEach(async () => view.cleanup());

describe("C5.1 host session request ordering", () => {
  it("uses the preceding response revision for rapid edits, before a render", async () => {
    await view.render(<Harness />);
    const revisions: number[] = [];
    rs.mocked(postCommand).mockImplementation(async (command) => {
      if (command.type !== "set") throw new Error("expected a property edit");
      revisions.push(command.baseRevision);
      return {
        ok: true,
        requestId: "test",
        result: result(command.baseRevision + 1),
      };
    });
    await act(async () => {
      expect(
        await Promise.all([
          session.active!.apply(command),
          session.active!.apply(command),
          session.active!.apply(command),
        ]),
      ).toEqual([true, true, true]);
    });
    expect(revisions).toEqual([1, 2, 3]);
    expect(session.result?.revision).toBe(4);
  });

  it("serializes style changes, reloads, and ordinary edits together", async () => {
    await view.render(<Harness />);
    const order: string[] = [];
    rs.mocked(postCommand).mockImplementationOnce(async () => {
      order.push("style");
      return { ok: true, requestId: "style", result: result(0) };
    });
    rs.mocked(fetchResult).mockImplementation(async () => {
      order.push("reload");
      return result(0);
    });
    rs.mocked(postCommand).mockImplementation(async (command) => {
      if (command.type !== "set") throw new Error("expected a property edit");
      order.push(`edit:${command.baseRevision}`);
      return { ok: true, requestId: "edit", result: result(1) };
    });
    await act(async () => {
      await Promise.all([
        session.active!.apply(style),
        session.active!.reload(),
        session.active!.apply(command),
      ]);
    });
    expect(order).toEqual(["style", "reload", "edit:0"]);
    expect(session.result?.revision).toBe(1);
  });

  it("applies queued custom rc patches to the last acknowledged settings", async () => {
    await view.render(<Harness />);
    rs.mocked(postCommand).mockImplementation(async (command) => {
      if (command.type !== "style") throw new Error("Expected style");
      const next = result(2);
      next.style = { ...next.style, rc: { ...next.style.rc, ...command.rc } };
      return { ok: true, requestId: "style", result: next };
    });
    const active = session.active!;
    await act(async () => {
      await Promise.all([
        active.apply({ ...style, rc: { fontSize: 17 } }),
        active.apply({ ...style, rc: { lineWidth: 5 } }),
      ]);
    });
    expect(session.result?.style?.rc).toMatchObject({
      fontSize: 17,
      lineWidth: 5,
    });
  });
  it("reports both a rejection and a failed refresh without resending either queued edit", async () => {
    await view.render(<Harness />);
    rs.mocked(postCommand).mockResolvedValueOnce({
      ok: false,
      requestId: "stale",
      error: { code: "stale_revision", message: "Stale edit" },
    });
    rs.mocked(fetchResult).mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      const active = session.active!;
      expect(
        await Promise.all([active.apply(command), active.apply(command)]),
      ).toEqual([false, false]);
    });
    expect(rs.mocked(postCommand)).toHaveBeenCalledTimes(1);
    expect(session.failures.map((f) => `${f.title}: ${f.detail}`)).toEqual([
      "Example: Stale edit. Refresh failed: offline",
      "Example: The figure is out of date. Reload it before editing.",
    ]);
  });

  it("reloads an out-of-date figure on the next catalog poll", async () => {
    rs.useFakeTimers();
    try {
      await view.render(<Harness />);
      rs.mocked(postCommand).mockResolvedValueOnce({
        ok: false,
        requestId: "stale",
        error: { code: "stale_revision", message: "Stale edit" },
      });
      rs.mocked(fetchResult).mockRejectedValueOnce(new Error("offline"));
      await act(async () => {
        expect(await session.active!.apply(command)).toBe(false);
      });
      expect(session.status).toBe("error");
      rs.mocked(fetchResult).mockResolvedValue(result(9));
      await act(async () => {
        await rs.advanceTimersByTimeAsync(1600);
      });
      expect(session.status).toBe("live");
      expect(session.result?.revision).toBe(9);
    } finally {
      rs.useRealTimers();
    }
  });

  it("recovers the queue after a failed edit", async () => {
    await view.render(<Harness />);
    rs.mocked(postCommand).mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      expect(await session.active!.apply(command)).toBe(false);
    });
    expect(session.failures).toContainEqual({
      id: "figure",
      title: "Example",
      operation: "edit",
      detail: "offline",
    });
    expect(session.status).toBe("error");
    expect(session.result?.revision).toBe(1);
    rs.mocked(postCommand).mockResolvedValue({
      ok: true,
      requestId: "ok",
      result: result(2),
    });
    await act(async () => {
      expect(await session.active!.apply(command)).toBe(true);
    });
    expect(session.failures).toContainEqual({
      id: "figure",
      title: "Example",
      operation: "edit",
      detail: "offline",
    });
    await act(async () => {
      session.selectFigure("figure");
    });
    expect(session.failures).toEqual([]);
    expect(session.status).toBe("live");
  });

  it("does not rebase a box computed from an older scene", async () => {
    await view.render(<Harness />);
    rs.mocked(postCommand).mockImplementation(async (command) => ({
      ok: true,
      requestId: "test",
      result: result((command.baseRevision ?? 0) + 1),
    }));
    const move = {
      type: "set",
      nodeId: "figure/0/legend",
      component: "geometry",
      property: "bbox",
      value: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 },
    } as const;
    await act(async () => {
      expect(
        await Promise.all([
          session.active!.apply(command),
          session.active!.apply(move),
        ]),
      ).toEqual([true, false]);
    });
    expect(
      rs.mocked(postCommand).mock.calls.map(([command]) => command),
    ).toEqual([{ ...command, baseRevision: 1 }]);
    expect(session.failures.at(-1)?.detail).toMatch(/changed before this edit/);
    await act(async () => {
      expect(await session.active!.apply(move)).toBe(true);
    });
    expect(rs.mocked(postCommand).mock.calls.at(-1)?.[0]).toEqual({
      ...move,
      baseRevision: 2,
    });
  });

  it("keeps the last figure on screen while a stale edit reloads", async () => {
    await view.render(<Harness />);
    let release: (value: ReturnType<typeof result>) => void = () => {};
    rs.mocked(postCommand).mockResolvedValueOnce({
      ok: false,
      requestId: "stale",
      error: { code: "stale_revision", message: "Changed elsewhere" },
    });
    rs.mocked(fetchResult).mockImplementation(
      () => new Promise((resolve) => (release = resolve)),
    );
    let applied: Promise<boolean> = Promise.resolve(true);
    await act(async () => {
      applied = session.active!.apply(command);
    });
    expect(session.status).toBe("loading");
    expect(session.result?.revision).toBe(1);
    await act(async () => {
      release(result(9));
      await applied;
    });
    expect(session.result?.revision).toBe(9);
  });

  it("refreshes stale state so the next edit can succeed", async () => {
    await view.render(<Harness />);
    rs.mocked(postCommand).mockResolvedValueOnce({
      ok: false,
      requestId: "stale",
      error: { code: "stale_revision", message: "Changed elsewhere" },
    });
    rs.mocked(fetchResult).mockResolvedValue(result(9));
    await act(async () => {
      expect(await session.active!.apply(command)).toBe(false);
    });
    expect(session.result?.revision).toBe(9);
    rs.mocked(postCommand).mockResolvedValue({
      ok: true,
      requestId: "ok",
      result: result(10),
    });
    await act(async () => {
      await session.active!.apply(command);
    });
    expect(
      rs.mocked(postCommand).mock.calls.map(([command]) => command),
    ).toEqual([
      { ...command, baseRevision: 1 },
      { ...command, baseRevision: 9 },
    ]);
  });

  it("posts every queued edit once to its original figure across a selection change", async () => {
    rs.mocked(fetchFigures).mockResolvedValue({
      figures: [
        { id: "a", title: "A", revision: 1 },
        { id: "b", title: "B", revision: 1 },
      ],
    });
    await view.render(<Harness />);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    rs.mocked(postCommand)
      .mockImplementationOnce(async () => {
        await held;
        return { ok: true, requestId: "1", result: result(2) };
      })
      .mockResolvedValueOnce({ ok: true, requestId: "2", result: result(3) });
    const original = session.active!;
    const first = original.apply(command);
    const second = original.apply(command);
    await act(async () => {
      session.selectFigure("b");
    });
    await act(async () => {
      release();
      expect(await Promise.all([first, second])).toEqual([true, true]);
    });
    expect(
      rs.mocked(postCommand).mock.calls.map(([edit, , id]) => [edit, id]),
    ).toEqual([
      [{ ...command, baseRevision: 1 }, "a"],
      [{ ...command, baseRevision: 2 }, "a"],
    ]);
    expect(session.figureId).toBe("b");
    expect(session.result?.revision).toBe(1);
  });

  it("loads and edits successfully in React StrictMode", async () => {
    await view.render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );
    expect(session.status).toBe("live");
    rs.mocked(postCommand).mockResolvedValue({
      ok: true,
      requestId: "ok",
      result: result(2),
    });
    await act(async () => {
      expect(await session.active!.apply(command)).toBe(true);
    });
    expect(session.result?.revision).toBe(2);
  });
});
