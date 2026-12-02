import { Caption1, Field } from "@fluentui/react-components";
import { formatSize } from "@/lib/format";
import { MM_PER_INCH } from "@/lib/units";
import { NumberField } from "./NumberField";
export function FigureDimensions({
  width,
  height,
  editable,
  onChange,
}: {
  width?: number;
  height?: number;
  editable: (axis: "width" | "height") => boolean;
  onChange: (axis: "width" | "height", inches: number) => Promise<boolean>;
}) {
  return (
    <>
      {(["width", "height"] as const).map((axis) => {
        const inches = axis === "width" ? width : height;
        return inches === undefined ? null : (
          <Field key={axis} label={axis === "width" ? "Width" : "Height"}>
            <NumberField
              value={inches * MM_PER_INCH}
              disabled={!editable(axis)}
              min={0.1 * MM_PER_INCH}
              step={0.1}
              format={formatSize}
              contentAfter="mm"
              onChange={(mm) => onChange(axis, mm / MM_PER_INCH)}
            />
          </Field>
        );
      })}
      {width !== undefined && height !== undefined && (
        <Caption1 style={{ gridColumn: "1 / -1" }}>
          Matplotlib size: {formatSize(width)} × {formatSize(height)} in
        </Caption1>
      )}
    </>
  );
}
