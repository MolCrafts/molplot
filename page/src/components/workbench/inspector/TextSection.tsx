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
  focus = false,
}: {
  node: Node;
  onSet: SetProperty;
  /** Open the section and put the caret in Content (double-click on the canvas). */
  focus?: boolean;
}): JSX.Element {
  const content = node.components.text?.content ?? "";
  const disabled = editState(node, "text", "content") !== "editable";

  return (
    <InspectorSection title="Text" open={focus}>
      <Field label="Content">
        <CommitInput
          key={node.id}
          value={content}
          disabled={disabled}
          autoFocus={focus && !disabled}
          onFocus={(event) => event.currentTarget.select()}
          onCommit={(next) => onSet("text", "content", next)}
        />
      </Field>
    </InspectorSection>
  );
}
