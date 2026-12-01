import type { JSX } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { WorkbenchShell } from "@/components/blocks/workbench-shell";
import { DataPanel, type DatumRef } from "@/components/workbench/DataPanel";
import { FigureCanvas } from "@/components/workbench/FigureCanvas";
import { FormatToolbar } from "@/components/workbench/FormatToolbar";
import { Inspector } from "@/components/workbench/Inspector";
import { LeftRail, type LeftTab } from "@/components/workbench/LeftRail";
import { PlotToolbar } from "@/components/workbench/PlotToolbar";
import { useHostSession } from "@/hooks/useHostSession";
import type { FigureSelection, WorkbenchObserver } from "@/lib/host";
import { INLINE_PANEL_BREAKPOINT } from "@/lib/layout";
import { defaultSelection, findNode, nodePath } from "@/lib/scene";

export function App({
  initialFigure,
}: {
  initialFigure?: import("../../core/src/figure_session").VegaFigureSession;
}): JSX.Element {
  const session = useHostSession(initialFigure);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>("figures");
  const [leftOpen, setLeftOpen] = useState(
    () =>
      typeof window === "undefined" ||
      window.innerWidth >= INLINE_PANEL_BREAKPOINT,
  );
  const [rightOpen, setRightOpen] = useState(
    () =>
      typeof window === "undefined" ||
      window.innerWidth >= INLINE_PANEL_BREAKPOINT,
  );
  const [grid, setGrid] = useState(false);
  const [fitToken, setFitToken] = useState(0);
  const [highlighted, setHighlighted] = useState<DatumRef | null>(null);
  const scene = session.result?.scene;

  useEffect(() => {
    void session.figureId;
    setSelectedId(null);
    setHighlighted(null);
  }, [session.figureId]);

  useEffect(() => {
    if (!scene) return;
    setSelectedId((current) => {
      if (current && findNode(scene.root, current)) return current;
      return defaultSelection(scene.root);
    });
  }, [scene]);

  const { result, figureId, readonly, applyRequest } = session;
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
    <div className="h-full w-full">
      <WorkbenchShell
        product="MolPlot"
        version={
          session.figures.find((figure) => figure.id === session.figureId)
            ?.title ?? "Figure workbench"
        }
        logo={
          <span
            aria-hidden
            className="flex size-6 items-center justify-center text-[24px] leading-none font-semibold text-accent"
          >
            ∿
          </span>
        }
        ribbon={
          !readonly && (
            <FormatToolbar
              key={session.figureId}
              node={
                scene && selectedId
                  ? findNode(scene.root, selectedId)
                  : undefined
              }
              onApply={session.apply}
            />
          )
        }
        toolbar={
          <PlotToolbar
            grid={grid}
            onToggleGrid={() => setGrid((value) => !value)}
            onFit={() => setFitToken((value) => value + 1)}
            onExport={session.download}
            formats={session.formats}
            onOpen={session.openFile}
            onSave={session.save}
            history={readonly ? undefined : session.result?.history}
            onHistory={(type) => void session.apply({ type })}
          />
        }
        left={
          <LeftRail
            tab={leftTab}
            onTabChange={setLeftTab}
            result={session.result}
            selectedId={selectedId}
            figures={session.figures}
            figureId={session.figureId}
            onSelectFigure={session.selectFigure}
            onSelect={setSelectedId}
          />
        }
        right={
          readonly ? (
            <DataPanel
              result={result}
              selectedId={selectedId}
              highlighted={highlighted}
              onSelect={setSelectedId}
              onHighlight={setHighlighted}
            />
          ) : (
            <Inspector
              key={`${session.figureId}-${selectedId}`}
              result={session.result}
              selectedId={selectedId}
              onApply={session.apply}
              highlighted={highlighted}
              onHighlight={setHighlighted}
              onSelect={setSelectedId}
              onApplyStyle={session.applyStyle}
              applying={session.status === "applying"}
              error={session.error}
            />
          )
        }
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onLeftOpenChange={setLeftOpen}
        onRightOpenChange={setRightOpen}
        canvas={
          <FigureCanvas
            readonly={readonly}
            key={session.figureId}
            result={session.result}
            selectedId={selectedId}
            highlighted={highlighted}
            grid={grid}
            fitToken={fitToken}
            onSelect={setSelectedId}
            onApply={session.apply}
            onMove={(nodeId, bbox) => {
              void session.apply({
                type: "set",
                nodeId,
                component: "geometry",
                property: "bbox",
                value: bbox,
              });
            }}
            status={session.status}
            error={session.error}
          />
        }
      />
    </div>
  );
}
