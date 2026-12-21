import { Field, makeStyles, Select, Switch } from "@fluentui/react-components";
import type { Node } from "@molcrafts/molplot/semantic";
import type { JSX } from "react";
import { NumberField } from "@/components/workbench/NumberField";
import type { ApplyEdit } from "@/lib/edits";
import { editArtist } from "@/lib/edits";
import { formatScience, parseNumberList, parseStringList } from "@/lib/format";
import { editState } from "@/lib/scene";
import { CommitInput } from "../CommitInput";
import { InspectorSection } from "../InspectorSection";

const useStyles = makeStyles({ list: { gridColumn: "1 / -1" } });
const AXIS_FORMATS = ["auto", "scientific", "plain", "percent"] as const;
const AXIS_SCALES = ["linear", "log", "symlog"] as const;

function formatTicks(values: readonly number[]) {
  const compact = values.map((value) => Number(value.toPrecision(15)));
  // Closely spaced ticks at a large offset can need every digit to stay distinct.
  return (
    new Set(compact).size === new Set(values).size ? compact : values
  ).join(", ");
}

export function AxisSection({
  node,
  onApply,
  showLimits = true,
}: {
  node: Node;
  onApply: ApplyEdit;
  showLimits?: boolean;
}): JSX.Element {
  const styles = useStyles();
  const axis = node.components.axis;
  const onSet = editArtist(node.id, onApply);
  const title = node.label ?? "Axis";
  const ticksText = formatTicks(axis?.ticks ?? []);
  const labelsText = (axis?.tickLabels ?? []).join(", ");
  return (
    <InspectorSection
      columns={2}
      title={title}
      open={showLimits || title.toLowerCase().startsWith("x")}
    >
      {showLimits ? (
        <>
          <Field label="Min">
            <NumberField
              value={axis?.min}
              step={0.1}
              format={formatScience}
              disabled={editState(node, "axis", "min") !== "editable"}
              onChange={(value) => onSet("axis", "min", value)}
            />
          </Field>
          <Field label="Max">
            <NumberField
              value={axis?.max}
              step={0.1}
              format={formatScience}
              disabled={editState(node, "axis", "max") !== "editable"}
              onChange={(value) => onSet("axis", "max", value)}
            />
          </Field>
        </>
      ) : null}
      <Field label="Scale">
        <Select
          appearance="underline"
          value={axis?.scale ?? "linear"}
          disabled={editState(node, "axis", "scale") !== "editable"}
          onChange={(_, { value }) => onSet("axis", "scale", value)}
        >
          {AXIS_SCALES.map((scale) => (
            <option key={scale} value={scale}>
              {scale[0].toUpperCase() + scale.slice(1)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Formatter">
        <Select
          appearance="underline"
          value={axis?.format ?? "auto"}
          disabled={editState(node, "axis", "format") !== "editable"}
          onChange={(_, { value }) => onSet("axis", "format", value)}
        >
          {AXIS_FORMATS.map((item) => (
            <option key={item} value={item}>
              {item[0].toUpperCase() + item.slice(1)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Grid">
        <Switch
          checked={axis?.grid ?? false}
          disabled={editState(node, "axis", "grid") !== "editable"}
          onChange={(_, data) => void onSet("axis", "grid", data.checked)}
        />
      </Field>
      <Field className={styles.list} label="Ticks">
        <CommitInput
          multiline
          key={node.id}
          value={ticksText}
          disabled={editState(node, "axis", "ticks") !== "editable"}
          onCommit={async (text) => {
            const next = parseNumberList(text);
            return next !== null && onSet("axis", "ticks", next);
          }}
        />
      </Field>
      <Field className={styles.list} label="Tick labels">
        <CommitInput
          multiline
          key={node.id}
          value={labelsText}
          disabled={editState(node, "axis", "tickLabels") !== "editable"}
          placeholder="auto"
          onCommit={(text) => {
            return onSet("axis", "tickLabels", parseStringList(text));
          }}
        />
      </Field>
    </InspectorSection>
  );
}
