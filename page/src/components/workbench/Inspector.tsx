import {
  Body1Strong,
  Caption1,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { Fragment, type JSX } from "react";
import { DataPanel, type DatumRef } from "@/components/workbench/DataPanel";
import { AppearanceSection } from "@/components/workbench/inspector/AppearanceSection";
import { AxesSection } from "@/components/workbench/inspector/AxesSection";
import { AxisSection } from "@/components/workbench/inspector/AxisSection";
import { FigureSection } from "@/components/workbench/inspector/FigureSection";
import { FillSection } from "@/components/workbench/inspector/FillSection";
import { GeometrySection } from "@/components/workbench/inspector/GeometrySection";
import { LineSection } from "@/components/workbench/inspector/LineSection";
import { MarkerSection } from "@/components/workbench/inspector/MarkerSection";
import { TextSection } from "@/components/workbench/inspector/TextSection";
import { TypographySection } from "@/components/workbench/inspector/TypographySection";
import { PresetPanel } from "@/components/workbench/PresetPanel";
import type { ApplyFigureEdit } from "@/lib/edits";
import { editArtist } from "@/lib/edits";
import type { HostResult } from "@/lib/host";
import { nodeDpi, nodePath, nodeTitle } from "@/lib/scene";
import { EmptyState } from "./EmptyState";
import { InspectorSection } from "./InspectorSection";

export function Inspector({
  result,
  selectedId,
  onApply,
  highlighted,
  onHighlight,
  onSelect,
  applying,
  onExample,
  editText = 0,
}: {
  result: HostResult;
  selectedId: string | null;
  onApply: ApplyFigureEdit;
  highlighted: DatumRef | null;
  onHighlight: (datum: DatumRef | null) => void;
  onSelect: (id: string) => void;
  applying: boolean;
  onExample?: () => void;
  /** Bumped to start editing the selected node's text. */
  editText?: number;
}): JSX.Element {
  const styles = useStyles();

  const path = selectedId ? nodePath(result.scene.root, selectedId) : [];
  const node = path.at(-1);
  if (!node) return <EmptyState compact heading="Nothing selected" />;
  const setValue = editArtist(node.id, onApply);

  return (
    <div className={styles.inspector}>
      <Fragment key={`${node.id}:${editText}`}>
        <header className={styles.identity}>
          <Body1Strong>{nodeTitle(node)}</Body1Strong>
          <Caption1>
            {path
              .map((item) => item.role[0].toUpperCase() + item.role.slice(1))
              .join(" / ")}
          </Caption1>
        </header>
        {node.role === "figure" ? (
          <FigureSection node={node} onSet={setValue} />
        ) : null}
        {node.role === "panel" ? (
          <AxesSection node={node} onSet={setValue} onApply={onApply} />
        ) : null}
        {node.role === "axis" ? (
          <AxisSection node={node} onApply={onApply} />
        ) : null}
        {node.components.stroke &&
        node.role !== "figure" &&
        node.role !== "panel" ? (
          <LineSection
            dpi={nodeDpi(result, node.id)}
            node={node}
            onSet={setValue}
          />
        ) : null}
        {node.components.fill &&
        node.role !== "figure" &&
        node.role !== "panel" ? (
          <FillSection node={node} onSet={setValue} />
        ) : null}
        {node.components.marker ? (
          <MarkerSection node={node} onSet={setValue} />
        ) : null}
        {node.components.text ? (
          <TextSection node={node} onSet={setValue} focus={editText > 0} />
        ) : null}
        {node.components.typography ? (
          <TypographySection node={node} onSet={setValue} />
        ) : null}
        {node.components.appearance ? (
          <AppearanceSection node={node} onSet={setValue} />
        ) : null}
        {node.components.geometry?.bbox &&
        node.role !== "figure" &&
        node.role !== "series" ? (
          <GeometrySection node={node} onSet={setValue} />
        ) : null}
      </Fragment>
      <InspectorSection
        title="Advanced settings"
        detail={result.script?.split(/[/\\]/).pop()}
      >
        <InspectorSection title="Data">
          <DataPanel
            onExample={onExample}
            result={result}
            selectedId={selectedId}
            highlighted={highlighted}
            onSelect={onSelect}
            onHighlight={onHighlight}
          />
        </InspectorSection>
        {result.style && (
          <InspectorSection title="Presets and global style">
            <PresetPanel
              style={result.style}
              applying={applying}
              onApplyStyle={onApply}
            />
          </InspectorSection>
        )}
      </InspectorSection>
    </div>
  );
}

const useStyles = makeStyles({
  inspector: {
    display: "flex",
    flexDirection: "column",
    padding: tokens.spacingHorizontalS,
  },
  identity: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    padding: tokens.spacingHorizontalS,
  },
});
