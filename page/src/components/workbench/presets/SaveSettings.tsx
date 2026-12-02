import { InspectorSection } from "../InspectorSection";
import { ChoiceField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

export function SaveSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Save">
      <ChoiceField
        label="Crop"
        value={rc.savefigBbox === "tight" ? "tight" : "standard"}
        options={["standard", "tight"]}
        disabled={disabled}
        onChange={(savefigBbox) => onCommit({ savefigBbox })}
      />
    </InspectorSection>
  );
}
