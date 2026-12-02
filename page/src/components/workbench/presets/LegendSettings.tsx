import { InspectorSection } from "../InspectorSection";
import { BoolField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

export function LegendSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Legend">
      <SizeField
        label="Size"
        value={rc.legendSize}
        unit="pt"
        disabled={disabled}
        onChange={(legendSize) => onCommit({ legendSize })}
      />
      <BoolField
        label="Frame"
        value={rc.legendFrame}
        disabled={disabled}
        onChange={(legendFrame) => onCommit({ legendFrame })}
      />
    </InspectorSection>
  );
}
