import { Field, Switch } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { OpacityField } from "@/components/workbench/FigureFields";
import type { SetProperty } from "@/lib/edits";
import { editState } from "@/lib/scene";
import { InspectorSection } from "../InspectorSection";

export function AppearanceSection({
  node,
  onSet,
}: {
  node: Node;
  onSet: SetProperty;
}): JSX.Element {
  const appearance = node.components.appearance;
  const visible = appearance?.visible !== false;
  return (
    <InspectorSection title="Appearance">
      <Field label="Visible">
        <Switch
          checked={visible}
          disabled={editState(node, "appearance", "visible") !== "editable"}
          onChange={(_, data) =>
            void onSet("appearance", "visible", data.checked)
          }
        />
      </Field>
      <OpacityField
        label="Opacity"
        value={appearance?.opacity}
        disabled={editState(node, "appearance", "opacity") !== "editable"}
        onChange={(value) => onSet("appearance", "opacity", value)}
      />
    </InspectorSection>
  );
}
