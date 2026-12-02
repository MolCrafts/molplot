import { ColorField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { ChoiceField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

const TICK_DIRS = ["in", "out", "inout"] as const;
export function TicksSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Ticks">
      <SizeField
        label="Size"
        value={rc.tickSize}
        unit="pt"
        disabled={disabled}
        onChange={(tickSize) => onCommit({ tickSize })}
      />
      <ChoiceField
        label="Direction"
        value={rc.tickDirection}
        options={TICK_DIRS}
        disabled={disabled}
        onChange={(tickDirection) => onCommit({ tickDirection })}
      />
      <ColorField
        label="Color"
        value={rc.tickColor}
        disabled={disabled}
        onChange={(tickColor) => onCommit({ tickColor })}
      />
    </InspectorSection>
  );
}
