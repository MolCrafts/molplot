import { Field, Select, Text } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { ColorField } from "@/components/workbench/FigureFields";
import { NumberField } from "@/components/workbench/NumberField";
import type { SetProperty } from "@/lib/edits";
import { formatSize, isBold } from "@/lib/format";
import { editState } from "@/lib/scene";
import { CommitInput } from "../CommitInput";
import { InspectorSection } from "../InspectorSection";

export function TypographySection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const typo = node.components.typography;
  return (
    <InspectorSection title="Typography">
      <ColorField
        label="Color"
        value={typo?.color}
        disabled={editState(node, "typography", "color") !== "editable"}
        onChange={(value) => onSet("typography", "color", value)}
      />
      <Field label="Size">
        {typo?.size == null ? (
          <Text>—</Text>
        ) : (
          <NumberField
            value={typo.size}
            min={1}
            step={0.1}
            format={formatSize}
            disabled={editState(node, "typography", "size") !== "editable"}
            onChange={(value) => onSet("typography", "size", value)}
            contentAfter="pt"
          />
        )}
      </Field>
      <Field label="Weight">
        <Select
          appearance="underline"
          value={isBold(typo?.weight) ? "bold" : "normal"}
          disabled={editState(node, "typography", "weight") !== "editable"}
          onChange={(_, { value }) => onSet("typography", "weight", value)}
        >
          <option value="normal">Normal</option>
          <option value="bold">Bold</option>
        </Select>
      </Field>
      <Field label="Style">
        <Select
          appearance="underline"
          value={String(typo?.style ?? "normal")}
          disabled={editState(node, "typography", "style") !== "editable"}
          onChange={(_, { value }) => onSet("typography", "style", value)}
        >
          <option value="normal">Normal</option>
          <option value="italic">Italic</option>
        </Select>
      </Field>
      <Field label="Family">
        <CommitInput
          key={node.id}
          value={typo?.family ?? ""}
          disabled={editState(node, "typography", "family") !== "editable"}
          onCommit={async (text) => {
            const next = text.trim();
            return !!next && onSet("typography", "family", next);
          }}
        />
      </Field>
    </InspectorSection>
  );
}
