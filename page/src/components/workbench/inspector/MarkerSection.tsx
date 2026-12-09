import { Field, Select, Text } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { ColorField } from "@/components/workbench/FigureFields";
import { NumberField } from "@/components/workbench/NumberField";
import type { SetProperty } from "@/lib/edits";
import { formatSize } from "@/lib/format";
import { editState } from "@/lib/scene";
import { InspectorSection } from "../InspectorSection";

export function MarkerSection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const marker = node.components.marker;
  const shape = marker?.shape ?? "none";
  return (
    <InspectorSection title="Markers" open columns={2}>
      <Field label="Shape">
        <Select
          appearance="underline"
          value={shape}
          disabled={editState(node, "marker", "shape") !== "editable"}
          onChange={(_, { value }) => onSet("marker", "shape", value)}
        >
          <option value="none">None</option>
          <option value="o">Circle</option>
          <option value="s">Square</option>
          <option value="^">Triangle</option>
          <option value="D">Diamond</option>
          <option value="x">X</option>
          <option value="+">Plus</option>
        </Select>
      </Field>
      <Field label="Size">
        {marker?.size == null ? (
          <Text>—</Text>
        ) : (
          <NumberField
            value={marker.size}
            min={0.1}
            step={0.1}
            format={formatSize}
            disabled={editState(node, "marker", "size") !== "editable"}
            onChange={(value) => onSet("marker", "size", value)}
            contentAfter="pt"
          />
        )}
      </Field>
      <ColorField
        label="Fill"
        value={marker?.color}
        disabled={editState(node, "marker", "color") !== "editable"}
        onChange={(value) => onSet("marker", "color", value)}
      />
    </InspectorSection>
  );
}
