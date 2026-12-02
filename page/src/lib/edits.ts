import type { Command, ComponentName } from "@molcrafts/molplot/semantic";
import type { StyleCommand } from "./host";
export type SetProperty = (
  component: ComponentName,
  property: string,
  value: unknown,
) => Promise<boolean>;

export type ApplyEdit = (
  command: Omit<Command, "baseRevision">,
) => Promise<boolean>;

export function editArtist(nodeId: string, apply: ApplyEdit): SetProperty {
  return (component, property, value) =>
    apply({ type: "set", nodeId, component, property, value });
}

export type ApplyFigureEdit = (
  command: Omit<Command, "baseRevision"> | StyleCommand,
) => Promise<boolean>;
