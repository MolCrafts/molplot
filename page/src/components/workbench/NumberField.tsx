import { type InputProps, makeStyles } from "@fluentui/react-components";
import { CommitInput } from "./CommitInput";

interface NumberFieldProps
  extends Omit<
    InputProps,
    "value" | "type" | "onChange" | "min" | "max" | "step"
  > {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  onChange: (value: number) => Promise<boolean>;
}

const useStyles = makeStyles({
  number: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
});

/** Keep scientific precision while editing. The spinner step is only an increment. */
export function NumberField({
  value,
  min,
  max,
  step,
  format = String,
  onChange,
  ...props
}: NumberFieldProps) {
  const styles = useStyles();
  return (
    <CommitInput
      {...props}
      input={{ className: styles.number }}
      type={format === String ? "number" : "text"}
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={format(value)}
      onCommit={async (draft) => {
        const parsed = Number(draft);
        if (!draft.trim() || !Number.isFinite(parsed)) return false;
        const next = Math.max(
          min ?? -Infinity,
          Math.min(max ?? Infinity, parsed),
        );
        if (!(await onChange(next))) return false;
        return format(next);
      }}
    />
  );
}
