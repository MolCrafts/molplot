import {
  Button,
  ColorArea,
  ColorPicker,
  ColorSlider,
  Field,
  Input,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { type JSX, useState } from "react";
import { defaultFigureInk } from "@/lib/figure-colors";
import { CommitInput } from "./CommitInput";
import { NumberField } from "./NumberField";

function fromHex(text: string) {
  const n = Number.parseInt(text.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(
    (channel) => channel / 255,
  );
  const v = Math.max(r, g, b),
    d = v - Math.min(r, g, b);
  const sector =
    v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: d ? (sector * 60 + 360) % 360 : 0, s: v ? d / v : 0, v };
}
function toHex({ h, s, v }: { h: number; s: number; v: number }) {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${[5, 3, 1].map(channel).join("")}`;
}
const useStyles = makeStyles({
  swatch: {
    height: "1rem",
    width: "1rem",
    borderRadius: tokens.borderRadiusSmall,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  picker: { display: "grid", gap: tokens.spacingVerticalM },
  field: { gridColumn: "1 / -1" },
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
});
export function ColorField({
  label,
  hideLabel = false,
  inline = false,
  size = "medium",
  value,
  disabled,
  onChange,
}: {
  label: string;
  hideLabel?: boolean;
  inline?: boolean;
  size?: "medium" | "small";
  value: string | undefined;
  disabled: boolean;
  onChange: (value: string) => Promise<boolean>;
}): JSX.Element {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(defaultFigureInk);
  const [color, setColor] = useState(() => fromHex(defaultFigureInk));
  const valid = /^#[0-9a-f]{6}$/i.test(draft);
  return (
    <Field
      className={styles.field}
      size={size}
      label={hideLabel ? undefined : label}
    >
      <div className={styles.row}>
        <Popover
          inline={inline}
          open={open}
          onOpenChange={(_, data) => {
            if (data.open) {
              const initial = value || defaultFigureInk;
              setDraft(initial);
              setColor(fromHex(initial));
            }
            setOpen(data.open);
          }}
        >
          <Tooltip
            content={hideLabel ? label : `Choose ${label.toLowerCase()}`}
            relationship="label"
          >
            <PopoverTrigger disableButtonEnhancement>
              <Button
                size="small"
                appearance="subtle"
                disabled={disabled || !value}
                aria-label={hideLabel ? label : `Choose ${label.toLowerCase()}`}
                icon={
                  <span
                    className={styles.swatch}
                    style={{ backgroundColor: value }}
                  />
                }
              />
            </PopoverTrigger>
          </Tooltip>
          <PopoverSurface
            role="dialog"
            aria-label={label}
            className={styles.picker}
          >
            <ColorPicker
              color={color}
              onColorChange={(_, data) => {
                setColor(data.color);
                setDraft(toHex(data.color));
              }}
            >
              <ColorArea
                inputX={{ "aria-label": "Saturation" }}
                inputY={{ "aria-label": "Brightness" }}
              />
              <ColorSlider aria-label="Hue" />
            </ColorPicker>
            <Field
              label="Hex color"
              validationState={valid ? "none" : "error"}
              validationMessage={
                valid ? undefined : "Enter six hexadecimal digits after #."
              }
            >
              <Input
                appearance="underline"
                value={draft}
                onChange={(_, d) => {
                  setDraft(d.value);
                  if (/^#[0-9a-f]{6}$/i.test(d.value))
                    setColor(fromHex(d.value));
                }}
              />
            </Field>
            <Button
              appearance="primary"
              disabled={!valid}
              onClick={async () => {
                if (await onChange(draft)) setOpen(false);
              }}
            >
              Apply
            </Button>
          </PopoverSurface>
        </Popover>
        {!hideLabel && (
          <CommitInput
            size={size}
            aria-label={label}
            disabled={disabled || !value}
            value={value?.toUpperCase() ?? ""}
            onCommit={async (text) =>
              /^#[0-9a-f]{6}$/i.test(text) && onChange(text)
            }
          />
        )}
      </div>
    </Field>
  );
}
export function OpacityField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number | undefined;
  disabled: boolean;
  onChange: (value: number) => Promise<boolean>;
}): JSX.Element | null {
  if (value == null) return null;
  const percent = Math.round(value * 100);
  return (
    <Field label={label}>
      <NumberField
        value={percent}
        contentAfter="%"
        min={0}
        max={100}
        step={1}
        disabled={disabled}
        onChange={(next) => onChange(next / 100)}
      />
    </Field>
  );
}
