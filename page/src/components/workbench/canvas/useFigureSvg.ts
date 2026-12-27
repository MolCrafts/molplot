import { type RefObject, useEffect, useLayoutEffect, useMemo } from "react";
import type { HostResult } from "@/lib/host";
import { findNode } from "@/lib/scene";
import { parseFigureSvg } from "@/lib/svg";
import {
  artistGid,
  clearDatumHighlight,
  clearPenSelection,
  findArtistPath,
  paintDatumHighlight,
  paintPenSelection,
} from "@/lib/svg-pen";
import type { DatumRef } from "../DataPanel";
export function useFigureSvg(
  pageRef: RefObject<HTMLDivElement | null>,
  result: HostResult,
  selectedId: string | null,
  highlighted: DatumRef | null,
) {
  const figure = useMemo(
    () => parseFigureSvg(result.view.svg, result.scene.engineId),
    [result.view.svg, result.scene.engineId],
  );
  const svg = figure.svg;
  useLayoutEffect(() => {
    const host = pageRef.current;
    if (!host) return;
    svg.setAttribute("draggable", "false");
    for (const [id, mark] of Object.entries(result.seriesMarks ?? {})) {
      const groups = svg.querySelectorAll(`.role-mark.${CSS.escape(mark)}`);
      if (groups.length === 1) groups[0].id = artistGid(id);
    }
    host.replaceChildren(svg);
  }, [pageRef, svg, result.seriesMarks]);

  useEffect(() => {
    if (!(svg instanceof SVGSVGElement)) return;
    clearPenSelection(svg);
    if (!selectedId) return;
    const node = findNode(result.scene.root, selectedId);
    if (node?.role !== "series") return;
    const path = findArtistPath(svg, selectedId);
    if (path) paintPenSelection(path);
  }, [selectedId, result, svg]);

  useEffect(() => {
    if (!(svg instanceof SVGSVGElement)) return;
    clearDatumHighlight(svg);
    if (!highlighted) return;
    const { nodeId, index } = highlighted;
    const point = result.datumPoints?.[nodeId]?.[index];
    if (point) paintDatumHighlight(svg, nodeId, point);
  }, [highlighted, result.datumPoints, svg]);
  return figure;
}
