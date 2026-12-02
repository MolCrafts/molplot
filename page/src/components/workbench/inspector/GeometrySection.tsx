import { Field } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { NumberField } from "@/components/workbench/NumberField";
import type { SetProperty } from "@/lib/edits";
import { formatSize } from "@/lib/format";
import { editState } from "@/lib/scene";
import { InspectorSection } from "../InspectorSection";

export function GeometrySection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element | null {
  const box = node.components.geometry?.bbox;
  const disabled = editState(node, "geometry", "bbox") !== "editable";
  if (!box) return null;
  const commit = (next: { x: number; y: number }) => {
    return onSet("geometry", "bbox", { ...box, ...next });
  };
  return (
    <InspectorSection title="Position">
      <Field label="x">
        <NumberField
          value={box.x}
          step={0.1}
          format={formatSize}
          disabled={disabled}
          onChange={(x) => commit({ x, y: box.y })}
        />
      </Field>
      <Field label="y">
        <NumberField
          value={box.y}
          step={0.1}
          format={formatSize}
          disabled={disabled}
          onChange={(y) => commit({ x: box.x, y })}
        />
      </Field>
    </InspectorSection>
  );
}
