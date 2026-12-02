import {
  Body1,
  Caption1Strong,
  Field,
  makeStyles,
  ToggleButton,
  Toolbar,
  ToolbarDivider,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { TextBoldRegular, TextItalicRegular } from "@fluentui/react-icons";
import type { Command, ComponentName, Node } from "@molcrafts/molplot/semantic";
import { LineControls } from "@/components/workbench/LineControls";
import { NumberField } from "@/components/workbench/NumberField";
import { editArtist } from "@/lib/edits";
import { isBold } from "@/lib/format";
import type { HostResult } from "@/lib/host";
import { editState, nodeDpi, nodeTitle } from "@/lib/scene";
import { CommitInput } from "./CommitInput";
import { elementIcon } from "./element-icon";
import { ColorField } from "./FigureFields";

export function FormatToolbar({
  node,
  result,
  onApply,
  readonly = false,
}: {
  node?: Node;
  result: HostResult | null;
  readonly?: boolean;
  onApply?: (command: Omit<Command, "baseRevision">) => Promise<boolean>;
}) {
  const styles = useStyles();
  const Icon = node && elementIcon(node.role);
  const selection =
    node && Icon ? (
      <Caption1Strong className={styles.selection}>
        <Icon aria-hidden="true" />
        {nodeTitle(node)}
      </Caption1Strong>
    ) : (
      <Body1 className={styles.empty}>Nothing selected</Body1>
    );
  if (!node || !result || !onApply)
    return (
      <Toolbar
        size="small"
        aria-label="Format selection"
        className={styles.ribbon}
      >
        {selection}
      </Toolbar>
    );
  const set = editArtist(node.id, onApply);
  const disabled = (component: ComponentName, property: string) =>
    readonly || editState(node, component, property) !== "editable";
  const typo = node.components.typography;
  const stroke = node.components.stroke;
  const bold = isBold(typo?.weight);
  const color = (component: "typography" | "fill", value?: string) => (
    <ColorField
      hideLabel
      size="small"
      label={component === "typography" ? "Font color" : "Fill color"}
      value={value}
      disabled={disabled(component, "color")}
      onChange={(value) => set(component, "color", value)}
    />
  );
  return (
    <Toolbar
      size="small"
      aria-label="Format selection"
      className={styles.ribbon}
    >
      {selection}
      <ToolbarDivider />
      {typo && (
        <>
          <Field size="small">
            <CommitInput
              size="small"
              aria-label="Font family"
              className={styles.family}
              key={node.id}
              value={typo.family ?? ""}
              disabled={disabled("typography", "family")}
              onCommit={async (text) =>
                !!text.trim() && set("typography", "family", text.trim())
              }
            />
          </Field>
          <Field size="small">
            <NumberField
              aria-label="Font size"
              value={typo.size ?? 10}
              min={1}
              step={0.1}
              disabled={disabled("typography", "size")}
              onChange={(value) => set("typography", "size", value)}
              size="small"
              contentAfter="pt"
              className={styles.width}
            />
          </Field>
          <Tooltip content="Bold" relationship="label">
            <ToggleButton
              size="small"
              appearance="subtle"
              icon={<TextBoldRegular />}
              aria-label="Bold"
              checked={bold}
              disabled={disabled("typography", "weight")}
              onClick={() =>
                set("typography", "weight", bold ? "normal" : "bold")
              }
            />
          </Tooltip>
          <Tooltip content="Italic" relationship="label">
            <ToggleButton
              size="small"
              appearance="subtle"
              icon={<TextItalicRegular />}
              aria-label="Italic"
              checked={typo.style === "italic"}
              disabled={disabled("typography", "style")}
              onClick={() =>
                set(
                  "typography",
                  "style",
                  typo.style === "italic" ? "normal" : "italic",
                )
              }
            />
          </Tooltip>
          {color("typography", typo.color)}
        </>
      )}
      {stroke && node.role !== "figure" && node.role !== "panel" && (
        <LineControls
          dpi={nodeDpi(result, node.id)}
          node={node}
          onSet={set}
          surface="toolbar"
          readonly={readonly}
        />
      )}
      {node.components.fill && color("fill", node.components.fill.color)}
    </Toolbar>
  );
}

const useStyles = makeStyles({
  ribbon: {
    display: "flex",
    height: "40px",
    boxSizing: "border-box",
    flexShrink: 0,
    overflowX: "auto",
    whiteSpace: "nowrap",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalM,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  empty: { color: tokens.colorNeutralForeground2 },
  selection: {
    display: "inline-flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    "& svg": { fontSize: tokens.fontSizeBase400 },
  },
  family: { width: "10rem" },
  width: { width: "6rem" },
});
