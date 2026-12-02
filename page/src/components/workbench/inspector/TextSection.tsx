import { Field } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import type { SetProperty } from "@/lib/edits";
import { editState } from "@/lib/scene";
import { CommitInput } from "../CommitInput";
import { InspectorSection } from "../InspectorSection";

export function TextSection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const content = node.components.text?.content ?? "";
  const disabled = editState(node, "text", "content") !== "editable";

  return (
    <InspectorSection title="Text">
      <Field label="Content">
        <CommitInput
          key={node.id}
          value={content}
          disabled={disabled}
          onCommit={(next) => onSet("text", "content", next)}
        />
      </Field>
    </InspectorSection>
  );
}
