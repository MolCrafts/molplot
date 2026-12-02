import { Body1Strong, Button } from "@fluentui/react-components";
import { defaultFigureInk } from "@/lib/figure-colors";
import { LINE_STYLES } from "@/lib/units";
import { ColorField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { ChoiceField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";
export function LinesSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Lines">
      <SizeField
        label="Width"
        value={rc.lineWidth}
        unit="pt"
        disabled={disabled}
        onChange={(lineWidth) => onCommit({ lineWidth })}
      />
      <ChoiceField
        label="Style"
        value={rc.lineStyle}
        options={LINE_STYLES}
        disabled={disabled}
        onChange={(lineStyle) => onCommit({ lineStyle })}
      />
      <SizeField
        label="Marker size"
        value={rc.markerSize}
        unit="pt"
        disabled={disabled}
        onChange={(markerSize) => onCommit({ markerSize })}
      />
      <Body1Strong>Series colors</Body1Strong>
      {rc.palette.map((color, index) => {
        const label = `Series color ${index + 1}`;
        return (
          <ColorField
            key={label}
            label={label}
            value={color}
            disabled={disabled}
            onChange={(value) =>
              onCommit({
                palette: rc.palette.map((c, i) => (i === index ? value : c)),
              })
            }
          />
        );
      })}
      <Button
        disabled={disabled}
        onClick={() => onCommit({ palette: [...rc.palette, defaultFigureInk] })}
      >
        Add series color
      </Button>
      <Button
        disabled={disabled || rc.palette.length === 1}
        onClick={() => onCommit({ palette: rc.palette.slice(0, -1) })}
      >
        Remove last color
      </Button>
    </InspectorSection>
  );
}
