import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import type { SetProperty } from "@/lib/edits";
import { InspectorSection } from "../InspectorSection";
import { LineControls } from "../LineControls";

export function LineSection({
  node,
  dpi,
  onSet,
}: {
  dpi: number;
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  return (
    <InspectorSection title="Line" open columns={2}>
      <LineControls surface="inspector" node={node} dpi={dpi} onSet={onSet} />
    </InspectorSection>
  );
}
