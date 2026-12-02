import { Field, makeStyles, Select, Text } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { SetProperty } from "@/lib/edits";
import { formatSize } from "@/lib/format";
import { editState } from "@/lib/scene";
import {
  dashForStyle,
  LINE_STYLES,
  type LineStyleId,
  ptToPx,
  pxToPt,
  styleForDash,
} from "@/lib/units";
import { ColorField } from "./FigureFields";
import { NumberField } from "./NumberField";

const useStyles = makeStyles({
  width: { width: "6rem" },
  quickWidth: { width: "3.5rem" },
});
export function LineControls({
  node,
  dpi,
  onSet,
  surface,
  readonly = false,
}: {
  node: Node;
  dpi: number;
  onSet: SetProperty;
  readonly?: boolean;
  surface: "inspector" | "toolbar" | "quick";
}) {
  const styles = useStyles();
  const stroke = node.components.stroke;
  if (!stroke) return null;
  const inspector = surface === "inspector";
  const widthLabel = inspector ? "Width" : "Line width";
  const styleLabel = inspector ? "Style" : "Line style";
  const hidden = !inspector;
  const disabled = (property: string) =>
    readonly || editState(node, "stroke", property) !== "editable";
  return (
    <>
      <ColorField
        label={inspector ? "Color" : "Line color"}
        inline={surface === "quick"}
        hideLabel={hidden}
        size={inspector ? "medium" : "small"}
        value={stroke.color}
        disabled={disabled("color")}
        onChange={(v) => onSet("stroke", "color", v)}
      />
      <Field
        size={inspector ? "medium" : "small"}
        label={hidden ? undefined : widthLabel}
      >
        {stroke.width === undefined ? (
          <Text>—</Text>
        ) : (
          <NumberField
            aria-label={widthLabel}
            size={inspector ? "medium" : "small"}
            className={
              inspector
                ? undefined
                : surface === "quick"
                  ? styles.quickWidth
                  : styles.width
            }
            contentAfter="pt"
            value={pxToPt(stroke.width, dpi)}
            format={inspector ? formatSize : undefined}
            min={0.1}
            step={0.1}
            disabled={disabled("width")}
            onChange={(v) => onSet("stroke", "width", ptToPx(v, dpi))}
          />
        )}
      </Field>
      <Field
        size={inspector ? "medium" : "small"}
        label={hidden ? undefined : styleLabel}
      >
        <Select
          appearance="underline"
          size={inspector ? "medium" : "small"}
          aria-label={styleLabel}
          value={styleForDash(stroke.dash)}
          disabled={disabled("dash")}
          onChange={(_, d) =>
            onSet("stroke", "dash", dashForStyle(d.value as LineStyleId, dpi))
          }
        >
          {LINE_STYLES.map((value) => (
            <option key={value} value={value}>
              {value === "dashdot"
                ? "Dash-dot"
                : value[0].toUpperCase() + value.slice(1)}
            </option>
          ))}
        </Select>
      </Field>
    </>
  );
}
