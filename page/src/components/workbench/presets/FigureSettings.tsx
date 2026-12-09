import { FigureDimensions } from "../FigureDimensions";
import { ColorField } from "../FigureFields";
import { InspectorSection } from "../InspectorSection";
import { SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

export function FigureSettings({ rc, disabled, onCommit }: RcSectionProps) {
  return (
    <InspectorSection title="Figure" columns={2}>
      <FigureDimensions
        width={rc.figureWidth}
        height={rc.figureHeight}
        editable={() => !disabled}
        onChange={(axis, inches) =>
          onCommit(
            axis === "width"
              ? { figureWidth: inches }
              : { figureHeight: inches },
          )
        }
      />
      <SizeField
        label="DPI"
        value={rc.dpi}
        step={10}
        min={50}
        disabled={disabled}
        onChange={(dpi) => onCommit({ dpi })}
      />
      <div>
        <ColorField
          label="Figure background"
          value={rc.figureFace}
          disabled={disabled}
          onChange={(figureFace) => onCommit({ figureFace })}
        />
      </div>
    </InspectorSection>
  );
}
