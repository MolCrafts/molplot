import { useEffect, useRef } from "react";

export type HistoryAction = "undo" | "redo";

export function isMacPlatform(): boolean {
  const nav = globalThis.navigator;
  return /Mac|iPhone|iPad/.test(nav?.platform || nav?.userAgent || "");
}

/** Platform key names for the tooltip, accessible name and aria-keyshortcuts. */
export function historyShortcuts(mac = isMacPlatform()) {
  return mac
    ? {
        undo: { label: "⌘Z", aria: "Meta+Z" },
        redo: { label: "⇧⌘Z", aria: "Shift+Meta+Z" },
      }
    : {
        undo: { label: "Ctrl+Z", aria: "Control+Z" },
        redo: { label: "Ctrl+Y", aria: "Control+Y Control+Shift+Z" },
      };
}

function editsText(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

/** The figure history action a key press asks for, or null. */
export function historyAction(
  event: KeyboardEvent,
  mac = isMacPlatform(),
): HistoryAction | null {
  if (event.defaultPrevented || event.altKey || editsText(event.target))
    return null;
  const primary = mac ? event.metaKey : event.ctrlKey;
  const other = mac ? event.ctrlKey : event.metaKey;
  if (!primary || other) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  if (key === "y" && !mac && !event.shiftKey) return "redo";
  return null;
}

/** Figure undo/redo from the keyboard. Text fields keep their own undo. */
export function useHistoryShortcuts(options: {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}): void {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    function keyDown(event: KeyboardEvent) {
      const action = historyAction(event);
      if (!action) return;
      const { canUndo, canRedo, onUndo, onRedo } = latest.current;
      event.preventDefault();
      if (action === "undo" && canUndo) onUndo();
      if (action === "redo" && canRedo) onRedo();
    }
    window.addEventListener("keydown", keyDown);
    return () => window.removeEventListener("keydown", keyDown);
  }, []);
}
