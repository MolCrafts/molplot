import { LINE_STYLES } from "@/lib/units";
import { ColorField, OpacityField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { ChoiceField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";
export function GridSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Grid">
      <ColorField
        label="Color"
        value={rc.gridColor}
        disabled={disabled}
        onChange={(gridColor) => onCommit({ gridColor })}
      />
      <ChoiceField
        label="Style"
        value={rc.gridStyle}
        options={LINE_STYLES}
        disabled={disabled}
        onChange={(gridStyle) => onCommit({ gridStyle })}
      />
      <SizeField
        label="Width"
        value={rc.gridWidth}
        unit="pt"
        disabled={disabled}
        onChange={(gridWidth) => onCommit({ gridWidth })}
      />
      <OpacityField
        label="Opacity"
        value={rc.gridAlpha}
        disabled={disabled}
        onChange={(gridAlpha) => onCommit({ gridAlpha })}
      />
    </InspectorSection>
  );
}
