import {
  ArrowAutofitContentRegular,
  ArrowDownloadRegular,
  ArrowRedoRegular,
  ArrowUndoRegular,
  FolderOpenRegular,
  GridRegular,
  SaveRegular,
} from "@fluentui/react-icons";
import type { HistoryAction } from "@molcrafts/molplot/semantic";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@molcrafts/ui";
import { type JSX, useRef } from "react";
import { IconButton } from "@/components/ui/icon-button";
import type { ExportFormat, HostResult } from "@/lib/host";

export function PlotToolbar({
  grid,
  onToggleGrid,
  onFit,
  onExport,
  formats,
  onOpen,
  onSave,
  history,
  onHistory,
}: {
  formats: readonly ExportFormat[];
  onOpen: (file: File) => void;
  onSave?: () => void;
  history?: HostResult["history"];
  onHistory: (action: HistoryAction) => void;
  grid: boolean;
  onToggleGrid: () => void;
  onFit: () => void;
  onExport: (fmt: ExportFormat) => void;
}): JSX.Element {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        hidden
        ref={fileInput}
        type="file"
        aria-label="Vega-Lite file"
        accept=".json,application/json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onOpen(file);
          event.target.value = "";
        }}
      />
      <IconButton
        icon={<FolderOpenRegular />}
        label="Open Vega-Lite file"
        onClick={() => fileInput.current?.click()}
      />
      {onSave && (
        <IconButton
          icon={<SaveRegular />}
          label="Save editable figure"
          onClick={onSave}
        />
      )}
      {history && (
        <>
          <IconButton
            icon={<ArrowUndoRegular />}
            label="Undo"
            disabled={!history.canUndo}
            onClick={() => onHistory("undo")}
          />
          <IconButton
            icon={<ArrowRedoRegular />}
            label="Redo"
            disabled={!history.canRedo}
            onClick={() => onHistory("redo")}
          />
        </>
      )}
      <IconButton
        icon={<ArrowAutofitContentRegular />}
        label="Fit canvas"
        onClick={onFit}
      />
      <IconButton
        icon={<GridRegular />}
        label="Canvas grid"
        selected={grid}
        onClick={onToggleGrid}
      />
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Export"
                className="size-control-compact border-0 shadow-none [&_svg]:size-4"
              >
                <ArrowDownloadRegular />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>Export</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end">
          {formats.map((fmt) => (
            <DropdownMenuItem key={fmt} onSelect={() => onExport(fmt)}>
              {fmt.toUpperCase()}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
