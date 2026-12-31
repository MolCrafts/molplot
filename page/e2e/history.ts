import { historyShortcuts } from "../src/hooks/useHistoryShortcuts";

// The browser runs on this machine, so both sides see the same platform.
const { undo, redo } = historyShortcuts();

/** The accessible names of the history commands on this platform. */
export const undoCommand = `Undo last edit (${undo.label})`;
export const redoCommand = `Redo (${redo.label})`;
