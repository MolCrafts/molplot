import {
  FluentProvider,
  makeStyles,
  Spinner,
  tokens,
} from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import type { JSX } from "react";
import { useLayoutEffect, useRef, useState } from "react";
import { WorkbenchShell } from "@/components/blocks/workbench-shell";
import { DataPanel, type DatumRef } from "@/components/workbench/DataPanel";
import { EmptyState } from "@/components/workbench/EmptyState";
import { FigureCanvas } from "@/components/workbench/FigureCanvas";
import { FormatToolbar } from "@/components/workbench/FormatToolbar";
import { Inspector } from "@/components/workbench/Inspector";
import { LeftRail, type LeftTab } from "@/components/workbench/LeftRail";
import { PlotToolbar } from "@/components/workbench/PlotToolbar";
import { useColorMode } from "@/hooks/useColorMode";
import { useHistoryShortcuts } from "@/hooks/useHistoryShortcuts";
import { useHostSession } from "@/hooks/useHostSession";
import type { FigureOperation } from "@/lib/figure-session";
import type { FigureSelection, WorkbenchObserver } from "@/lib/host";
import { defaultSelection, findNode, nodePath } from "@/lib/scene";

import { useDocumentTheme } from "@/styles/useDocumentTheme";

function figureFailureMessage(operation: FigureOperation, title: string) {
  switch (operation) {
    case "load":
      return `Could not load ${title}.`;
    case "ticks":
      return `Could not update the tick labels on ${title}.`;
    case "style":
      return `Could not apply the requested style to ${title}.`;
    case "redo":
      return `Could not redo the edit to ${title}.`;
    case "undo":
      return `Could not undo the last edit to ${title}.`;
    case "edit":
      return `Could not apply the edit to ${title}.`;
  }
}

const useStyles = makeStyles({
  canvasStatus: {
    height: "100%",
    boxSizing: "border-box",
    display: "grid",
    placeContent: "center",
    textAlign: "center",
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground2,
  },
});
export function App({
  initialFigure,
}: {
  initialFigure?: import("../../core/src/figure_session").VegaFigureSession;
}): JSX.Element {
  const mode = useColorMode();
  const theme = useDocumentTheme(mode.dark);
  const styles = useStyles();

  const session = useHostSession(initialFigure);
  function chooseFile() {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,application/json";
    picker.onchange = () => {
      const selected = picker.files?.[0];
      if (selected) void session.openFile(selected);
    };
    picker.click();
  }
  const useFile = session.localOnly || session.readonly;
  const [selection, setSelection] = useState<{
    figureId: string | null;
    id: string | null;
  }>();
  const setSelectedId = (id: string | null) =>
    setSelection({ figureId: session.figureId, id });
  const [textEdit, setTextEdit] = useState<{
    figureId: string | null;
    id: string;
    seq: number;
  }>();
  const editText = (id: string) => {
    setSelectedId(id);
    setTextEdit((previous) => ({
      figureId: session.figureId,
      id,
      seq: (previous?.seq ?? 0) + 1,
    }));
  };
  const [leftTab, setLeftTab] = useState<LeftTab>("figures");
  const [copyError, setCopyError] = useState<string | null>(null);
  const [grid, setGrid] = useState(false);
  const fitRef = useRef<(() => void) | null>(null);
  const [highlight, setHighlight] = useState<{
    figureId: string | null;
    point: DatumRef | null;
  }>();
  const highlighted =
    highlight?.figureId === session.figureId ? highlight.point : null;
  const setHighlighted = (point: DatumRef | null) =>
    setHighlight({ figureId: session.figureId, point });
  const scene = session.result?.scene;

  const selectedId =
    scene &&
    selection?.figureId === session.figureId &&
    (selection.id === null || findNode(scene.root, selection.id))
      ? selection.id
      : scene
        ? defaultSelection(scene.root)
        : null;

  const { result, figureId, readonly, applyRequest } = session;
  const canUndo = !readonly && Boolean(result?.history?.canUndo);
  const canRedo = !readonly && Boolean(result?.history?.canRedo);
  const undo = () => session.active?.apply({ type: "undo" });
  const redo = () => session.active?.apply({ type: "redo" });
  useHistoryShortcuts({ canUndo, canRedo, onUndo: undo, onRedo: redo });
  const openDataFigure =
    result?.scene.engineId === "vega"
      ? chooseFile
      : readonly
        ? undefined
        : session.showExample;
  const observed = useRef<FigureSelection | null>(null);
  const apply = useRef(applyRequest);
  useLayoutEffect(() => {
    const observer: WorkbenchObserver = {
      getSelection: () => structuredClone(observed.current),
      apply: async (request) =>
        structuredClone(await apply.current(structuredClone(request))),
    };
    window.molplot = observer;
    return () => {
      observed.current = null;
      if (window.molplot === observer) delete window.molplot;
    };
  }, []);
  useLayoutEffect(() => {
    apply.current = applyRequest;
    const path =
      result && selectedId ? nodePath(result.scene.root, selectedId) : [];
    const selected = path.at(-1);
    const selection: FigureSelection | null =
      result && result.figureId === figureId && figureId
        ? {
            figureId,
            revision: result.revision,
            engineId: result.scene.engineId,
            readonly,
            path: path.map(({ id, role, label }) => ({ id, role, label })),
            node: selected
              ? {
                  id: selected.id,
                  role: selected.role,
                  label: selected.label,
                  components: selected.components,
                  editability: selected.editability,
                }
              : null,
          }
        : null;
    observed.current = selection;
    window.dispatchEvent(
      new CustomEvent("molplot:selection", {
        detail: structuredClone(selection),
      }),
    );
  }, [result, figureId, readonly, selectedId, applyRequest]);

  return (
    <FluentProvider theme={theme}>
      <WorkbenchShell
        ribbon={
          <FormatToolbar
            result={result}
            key={figureId}
            node={
              scene && selectedId ? findNode(scene.root, selectedId) : undefined
            }
            readonly={readonly}
            onApply={session.active?.apply}
          />
        }
        notice={
          <>
            {session.catalogError ? (
              <ErrorBar
                sentence="The workbench lost its connection to the figure host."
                detail={session.catalogError}
              />
            ) : (
              session.failures.map((f) => (
                <ErrorBar
                  key={JSON.stringify(f)}
                  sentence={figureFailureMessage(f.operation, f.title)}
                  detail={f.detail}
                  dismiss={() => session.dismissFailure(f)}
                />
              ))
            )}
            {copyError && (
              <ErrorBar
                sentence="Could not copy the command."
                detail={copyError}
                dismiss={() => setCopyError(null)}
              />
            )}
            {session.fileError && (
              <ErrorBar
                sentence={session.fileError.message}
                detail={session.fileError.detail}
                dismiss={session.dismissFileError}
              />
            )}
            {session.exampleError && (
              <ErrorBar
                sentence="Could not open the example figure."
                detail={session.exampleError}
                dismiss={session.dismissExampleError}
              />
            )}
          </>
        }
        toolbar={(panelControls) => (
          <PlotToolbar
            panelControls={panelControls}
            figureTitle={
              session.figures.find((f) => f.id === figureId)?.title ?? ""
            }
            onReconnect={session.catalogError ? session.reconnect : undefined}
            onOpen={chooseFile}
            onSave={session.save}
            formats={session.active?.transport.formats ?? []}
            canUndo={canUndo}
            canRedo={canRedo}
            onRedo={redo}
            onUndo={undo}
            canRestore={
              !readonly &&
              Boolean(session.result?.style && session.result.script)
            }
            onRestore={() =>
              session.active?.apply({
                type: "style",
                source: "script",
                name: "script",
                keepEdits: false,
              })
            }
            hasFigure={Boolean(session.result)}
            preference={mode.preference}
            onChooseMode={mode.choose}
            grid={grid}
            onToggleGrid={() => setGrid((value) => !value)}
            onFit={() => fitRef.current?.()}
            onExport={session.download}
          />
        )}
        left={
          <LeftRail
            tab={leftTab}
            onTabChange={setLeftTab}
            result={session.result}
            selectedId={selectedId}
            figures={session.catalogError ? [] : session.figures}
            figureId={session.figureId}
            onSelectFigure={session.selectFigure}
            onSelect={setSelectedId}
          />
        }
        right={
          session.active && session.result ? (
            readonly ? (
              <DataPanel
                result={session.result}
                selectedId={selectedId}
                highlighted={highlighted}
                onSelect={setSelectedId}
                onHighlight={setHighlighted}
                onExample={openDataFigure}
              />
            ) : (
              <Inspector
                onExample={openDataFigure}
                key={session.figureId}
                result={session.result}
                selectedId={selectedId}
                onApply={session.active.apply}
                highlighted={highlighted}
                onHighlight={setHighlighted}
                onSelect={setSelectedId}
                applying={session.status === "applying"}
                editText={
                  textEdit?.figureId === session.figureId &&
                  textEdit.id === selectedId
                    ? textEdit.seq
                    : 0
                }
              />
            )
          ) : session.failures.length ? (
            <EmptyState compact heading="Nothing selected" />
          ) : null
        }
        canvas={
          session.active && session.result ? (
            <FigureCanvas
              readonly={readonly}
              key={session.figureId}
              result={session.result}
              selectedId={selectedId}
              highlighted={highlighted}
              grid={grid}
              fitRef={fitRef}
              onSelect={setSelectedId}
              onEditText={editText}
              onApply={session.active.apply}
              applying={session.status === "applying"}
            />
          ) : (
            <div className={styles.canvasStatus}>
              {session.status === "loading" ? (
                <Spinner label="Loading figure…" />
              ) : !session.catalogError && !session.figures.length ? (
                <EmptyState
                  heading="No figures"
                  onCopyError={setCopyError}
                  action="Open"
                  onAction={useFile ? chooseFile : session.showExample}
                />
              ) : null}
            </div>
          )
        }
      />
    </FluentProvider>
  );
}
