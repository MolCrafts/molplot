import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { ColorField, OpacityField } from "@/components/workbench/FigureFields";
import type { SetProperty } from "@/lib/edits";
import { editState } from "@/lib/scene";
import { InspectorSection } from "../InspectorSection";

export function FillSection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const fill = node.components.fill;
  return (
    <InspectorSection title="Fill">
      <ColorField
        label="Fill color"
        value={fill?.color}
        disabled={editState(node, "fill", "color") !== "editable"}
        onChange={(value) => onSet("fill", "color", value)}
      />
      <OpacityField
        label="Fill opacity"
        value={fill?.opacity}
        disabled={editState(node, "fill", "opacity") !== "editable"}
        onChange={(value) => onSet("fill", "opacity", value)}
      />
    </InspectorSection>
  );
}
