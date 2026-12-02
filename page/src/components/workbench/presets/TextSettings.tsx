import { MessageBar, MessageBarBody } from "@fluentui/react-components";
import type { StyleState } from "@/lib/host";
import { ColorField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { BoolField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

export function TextSettings({
  rc,
  disabled,
  onCommit,
  latex,
}: RcSectionProps & Pick<StyleState, "latex">) {
  return (
    <InspectorSection title="Text">
      <ColorField
        label="Color"
        value={rc.textColor}
        disabled={disabled}
        onChange={(textColor) => onCommit({ textColor })}
      />
      <BoolField
        label="TeX"
        value={rc.usetex}
        disabled={disabled || !latex.available}
        onChange={(usetex) => onCommit({ usetex })}
      />
      {!latex.available && latex.hint ? (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>{latex.hint}</MessageBarBody>
        </MessageBar>
      ) : null}
    </InspectorSection>
  );
}
