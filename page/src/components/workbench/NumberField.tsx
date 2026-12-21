import { type InputProps, makeStyles } from "@fluentui/react-components";
import { CommitInput } from "./CommitInput";

interface NumberFieldProps
  extends Omit<
    InputProps,
    "value" | "type" | "onChange" | "min" | "max" | "step"
  > {
  /** No single value (mixed members, or unknown): the field shows `placeholder`. */
  value: number | null | undefined;
  min?: number;
  max?: number;
  /** Kept for callers; a text field has no stepper. */
  step?: number;
  format?: (value: number) => string;
  onChange: (value: number) => Promise<boolean>;
}

const useStyles = makeStyles({
  number: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
});

/**
 * Decimal text entry (C5.1, numeric values): the complete value is parsed and
 * clamped before one commit. No browser spinner, so units sit in contentAfter.
 */
export function NumberField({
  value,
  min,
  max,
  step: _step,
  format = String,
  placeholder = "Mixed",
  onChange,
  ...props
}: NumberFieldProps) {
  const styles = useStyles();
  return (
    <CommitInput
      {...props}
      input={{ className: styles.number }}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      value={value == null ? "" : format(value)}
      onCommit={async (draft) => {
        const parsed = Number(draft.trim().replace("\u2212", "-"));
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
