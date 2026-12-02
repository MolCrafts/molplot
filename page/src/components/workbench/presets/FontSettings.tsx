import { isBold } from "@/lib/format";
import { InspectorSection } from "../InspectorSection";
import { ChoiceField, SizeField } from "./RcFields";
import type { RcSectionProps } from "./RcSectionProps";

const FAMILIES = ["sans-serif", "serif", "monospace"] as const;
export function FontSettings({ rc, disabled, onCommit }: RcSectionProps) {
  const families = [...new Set([rc.fontFamily, ...FAMILIES])];
  return (
    <InspectorSection title="Font">
      <ChoiceField
        label="Family"
        value={rc.fontFamily}
        options={families}
        disabled={disabled}
        onChange={(fontFamily) => onCommit({ fontFamily })}
      />
      <SizeField
        label="Size"
        value={rc.fontSize}
        unit="pt"
        disabled={disabled}
        onChange={(fontSize) => onCommit({ fontSize })}
      />
      <ChoiceField
        label="Weight"
        value={isBold(rc.fontWeight) ? "bold" : "normal"}
        options={["normal", "bold"]}
        disabled={disabled}
        onChange={(fontWeight) => onCommit({ fontWeight })}
      />
      <ChoiceField
        label="Style"
        value={rc.fontStyle === "italic" ? "italic" : "normal"}
        options={["normal", "italic"]}
        disabled={disabled}
        onChange={(fontStyle) => onCommit({ fontStyle })}
      />
    </InspectorSection>
  );
}
