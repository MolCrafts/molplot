import { afterEach, beforeEach, describe, expect, it, rs } from "@rstest/core";
import { act } from "react";
import { useHistoryShortcuts } from "@/hooks/useHistoryShortcuts";
import { mount } from "./dom";

let view: ReturnType<typeof mount>;
beforeEach(() => {
  view = mount();
});
afterEach(async () => view.cleanup());

function Harness(props: Parameters<typeof useHistoryShortcuts>[0]) {
  useHistoryShortcuts(props);
  return <input aria-label="Field" />;
}

async function key(init: KeyboardEventInit, target: EventTarget = window) {
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
}

describe("useHistoryShortcuts", () => {
  it("undoes and redoes the figure only when history allows it", async () => {
    const onUndo = rs.fn();
    const onRedo = rs.fn();
    await view.render(
      <Harness canUndo canRedo={false} onUndo={onUndo} onRedo={onRedo} />,
    );
    await key({ key: "z", ctrlKey: true });
    await key({ key: "y", ctrlKey: true });
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).not.toHaveBeenCalled();
    await key({ key: "z", ctrlKey: true }, view.getByLabelText("Field"));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
