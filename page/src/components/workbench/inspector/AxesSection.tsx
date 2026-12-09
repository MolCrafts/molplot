import { Field, Text } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { AxisSection } from "@/components/workbench/inspector/AxisSection";
import { FillSection } from "@/components/workbench/inspector/FillSection";
import { NumberField } from "@/components/workbench/NumberField";
import type { ApplyEdit, SetProperty } from "@/lib/edits";
import { formatScience } from "@/lib/format";
import { editState } from "@/lib/scene";
import { InspectorSection } from "../InspectorSection";

export function AxesSection({
  node,
  onSet,
  onApply,
}: {
  node: Node;
  onSet: SetProperty;
  onApply: ApplyEdit;
}): JSX.Element {
  const layout = node.components.layout;
  const limit = (
    label: string,
    property: "xMin" | "xMax" | "yMin" | "yMax",
  ) => {
    const value = layout?.[property];
    return (
      <Field label={label}>
        {value == null ? (
          <Text>—</Text>
        ) : (
          <NumberField
            value={value}
            step={0.1}
            format={formatScience}
            disabled={editState(node, "layout", property) !== "editable"}
            onChange={(next) => onSet("layout", property, next)}
          />
        )}
      </Field>
    );
  };
  return (
    <>
      <InspectorSection title="Axes" open columns={2}>
        {limit("X min", "xMin")}
        {limit("X max", "xMax")}
        {limit("Y min", "yMin")}
        {limit("Y max", "yMax")}
      </InspectorSection>
      {node.children
        .filter((child) => child.role === "axis")
        .map((child) => (
          <AxisSection
            key={child.id}
            node={child}
            onApply={onApply}
            showLimits={false}
          />
        ))}
      <FillSection node={node} onSet={onSet} />
    </>
  );
}
