import { ColorField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { BoolField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

export function AxesSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Axes">
      <ColorField
        label="Plot background"
        value={rc.axesFace}
        disabled={disabled}
        onChange={(axesFace) => onCommit({ axesFace })}
      />
      <ColorField
        label="Border color"
        value={rc.axesEdge}
        disabled={disabled}
        onChange={(axesEdge) => onCommit({ axesEdge })}
      />
      <SizeField
        label="Border width"
        value={rc.axesLineWidth}
        unit="pt"
        disabled={disabled}
        onChange={(axesLineWidth) => onCommit({ axesLineWidth })}
      />
      <SizeField
        label="Title size"
        value={rc.titleSize}
        unit="pt"
        disabled={disabled}
        onChange={(titleSize) => onCommit({ titleSize })}
      />
      <SizeField
        label="Axis label size"
        value={rc.labelSize}
        unit="pt"
        disabled={disabled}
        onChange={(labelSize) => onCommit({ labelSize })}
      />
      <ColorField
        label="Axis label color"
        value={rc.labelColor}
        disabled={disabled}
        onChange={(labelColor) => onCommit({ labelColor })}
      />
      <BoolField
        label="Grid"
        value={rc.grid}
        disabled={disabled}
        onChange={(grid) => onCommit({ grid })}
      />
    </InspectorSection>
  );
}
