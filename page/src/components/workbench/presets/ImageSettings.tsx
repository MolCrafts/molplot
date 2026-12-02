import { InspectorSection } from "../InspectorSection";
import { ChoiceField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

const CMAPS = [
  "viridis",
  "plasma",
  "inferno",
  "magma",
  "cividis",
  "coolwarm",
  "gray",
  "turbo",
] as const;
export function ImageSettings({ rc, disabled, onCommit }: RcSectionProps) {
  const cmaps = [...new Set([rc.cmap, ...CMAPS])];
  return (
    <InspectorSection title="Image">
      <ChoiceField
        label="Colormap"
        value={rc.cmap}
        options={cmaps}
        disabled={disabled}
        onChange={(cmap) => onCommit({ cmap })}
      />
    </InspectorSection>
  );
}
