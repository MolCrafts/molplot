import { Field, Select, Switch } from "@fluentui/react-components";
import type { JSX } from "react";
import { NumberField } from "@/components/workbench/NumberField";
import { formatSize } from "@/lib/format";

export function SizeField({
  label,
  value,
  unit,
  min = 0.1,
  step = 0.1,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  step?: number;
  disabled: boolean;
  onChange: (value: number) => Promise<boolean>;
}): JSX.Element {
  return (
    <Field label={label}>
      <NumberField
        value={value}
        min={min}
        step={step}
        format={formatSize}
        disabled={disabled}
        onChange={onChange}
        contentAfter={unit}
      />
    </Field>
  );
}

export function ChoiceField({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  disabled: boolean;
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <Field label={label}>
      <Select
        appearance="underline"
        value={value}
        disabled={disabled}
        onChange={(_, data) => onChange(data.value)}
      >
        {options.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function BoolField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}): JSX.Element {
  return (
    <Field label={label}>
      <Switch
        checked={value}
        disabled={disabled}
        onChange={(_, data) => onChange(data.checked)}
      />
    </Field>
  );
}
