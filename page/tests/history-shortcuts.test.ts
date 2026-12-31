import { describe, expect, it } from "@rstest/core";
import { historyAction, historyShortcuts } from "@/hooks/useHistoryShortcuts";

function press(init: KeyboardEventInit, target?: EventTarget) {
  const event = new KeyboardEvent("keydown", { cancelable: true, ...init });
  if (target) Object.defineProperty(event, "target", { value: target });
  return event;
}

describe("figure history shortcuts", () => {
  it("maps Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z off macOS", () => {
    expect(historyAction(press({ key: "z", ctrlKey: true }), false)).toBe(
      "undo",
    );
    expect(historyAction(press({ key: "y", ctrlKey: true }), false)).toBe(
      "redo",
    );
    expect(
      historyAction(press({ key: "Z", ctrlKey: true, shiftKey: true }), false),
    ).toBe("redo");
    expect(historyAction(press({ key: "z", metaKey: true }), false)).toBeNull();
  });

  it("maps Cmd+Z and Shift+Cmd+Z on macOS", () => {
    expect(historyAction(press({ key: "z", metaKey: true }), true)).toBe(
      "undo",
    );
    expect(
      historyAction(press({ key: "z", metaKey: true, shiftKey: true }), true),
    ).toBe("redo");
    expect(historyAction(press({ key: "z", ctrlKey: true }), true)).toBeNull();
  });

  it("leaves text fields their own undo", () => {
    for (const tag of ["input", "textarea"]) {
      const field = document.createElement(tag);
      expect(
        historyAction(press({ key: "z", ctrlKey: true }, field), false),
      ).toBeNull();
    }
  });

  it("names the platform keys", () => {
    expect(historyShortcuts(false).undo.label).toBe("Ctrl+Z");
    expect(historyShortcuts(true).redo.label).toBe("⇧⌘Z");
  });
});
