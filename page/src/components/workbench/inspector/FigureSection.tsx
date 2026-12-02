import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { FillSection } from "@/components/workbench/inspector/FillSection";
import type { SetProperty } from "@/lib/edits";
import { editState } from "@/lib/scene";
import { FigureDimensions } from "../FigureDimensions";
import { InspectorSection } from "../InspectorSection";

export function FigureSection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const layout = node.components.layout;
  return (
    <>
      <InspectorSection title="Figure">
        <FigureDimensions
          width={layout?.width}
          height={layout?.height}
          editable={(axis) => editState(node, "layout", axis) === "editable"}
          onChange={(axis, inches) => onSet("layout", axis, inches)}
        />
      </InspectorSection>
      <FillSection node={node} onSet={onSet} />
    </>
  );
}
