import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  ToggleButton,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowAutofitContentRegular,
  ArrowDownloadRegular,
  ArrowRedoRegular,
  ArrowResetRegular,
  ArrowSyncRegular,
  ArrowUndoRegular,
  FolderOpenRegular,
  GridRegular,
  MoreHorizontalRegular,
  SaveRegular,
} from "@fluentui/react-icons";
import type { ReactNode } from "react";
import type { ColorPreference } from "@/hooks/useColorMode";
import { historyShortcuts } from "@/hooks/useHistoryShortcuts";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/host";
import { useCommandStyles } from "./command-styles";
import { ThemeMenu } from "./ThemeMenu";
export function PlotToolbar({
  panelControls,
  figureTitle,
  hasFigure,
  onOpen,
  onReconnect,
  onSave,
  formats,
  onRedo,
  canRedo,
  onUndo,
  onRestore,
  canRestore,
  canUndo,
  grid,
  onToggleGrid,
  onFit,
  onExport,
  preference,
  onChooseMode,
}: {
  panelControls: ReactNode;
  figureTitle: string;
  hasFigure: boolean;
  onOpen: () => void;
  onReconnect?: () => void;
  onSave?: () => void;
  formats: readonly ExportFormat[];
  onRedo: () => void;
  canRedo: boolean;
  onUndo: () => void;
  onRestore: () => void;
  canUndo: boolean;
  canRestore: boolean;
  grid: boolean;
  onToggleGrid: () => void;
  onFit: () => void;
  onExport: (format: ExportFormat) => void;
  preference: ColorPreference;
  onChooseMode: (mode: ColorPreference) => void;
}) {
  const styles = useCommandStyles();
  const keys = historyShortcuts();
  const undoName = `Undo last edit (${keys.undo.label})`;
  const redoName = `Redo (${keys.redo.label})`;
  return (
    <Toolbar
      className={styles.commands}
      size="small"
      aria-label="Figure commands"
    >
      <ToolbarDivider className={styles.wide} />
      {onReconnect && (
        <Tooltip content="Reconnect to host" relationship="label">
          <ToolbarButton
            aria-label="Reconnect to host"
            icon={<ArrowSyncRegular />}
            onClick={onReconnect}
          />
        </Tooltip>
      )}
      <Menu>
        <Tooltip content="More figure commands" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <ToolbarButton
              className={styles.compact}
              aria-label="More figure commands"
              icon={<MoreHorizontalRegular />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={onOpen}>Open Vega-Lite file</MenuItem>
            <MenuItem disabled={!onSave} onClick={onSave}>
              Save editable figure
            </MenuItem>
            <MenuItem disabled={!canRedo} onClick={onRedo}>
              Redo
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <Tooltip content="Open Vega-Lite file" relationship="label">
        <ToolbarButton
          className={styles.wide}
          aria-label="Open Vega-Lite file"
          icon={<FolderOpenRegular />}
          onClick={onOpen}
        />
      </Tooltip>
      <Tooltip content="Save editable figure" relationship="label">
        <ToolbarButton
          className={styles.wide}
          aria-label="Save editable figure"
          icon={<SaveRegular />}
          disabled={!onSave}
          onClick={onSave}
        />
      </Tooltip>
      <ToolbarDivider className={styles.wide} />
      <Tooltip content={undoName} relationship="label">
        <ToolbarButton
          aria-label={undoName}
          aria-keyshortcuts={keys.undo.aria}
          disabledFocusable={!canUndo}
          disabled={!canUndo}
          icon={<ArrowUndoRegular />}
          onClick={onUndo}
        />
      </Tooltip>
      <Tooltip content={redoName} relationship="label">
        <ToolbarButton
          className={styles.wide}
          aria-label={redoName}
          aria-keyshortcuts={keys.redo.aria}
          icon={<ArrowRedoRegular />}
          disabled={!canRedo}
          onClick={onRedo}
        />
      </Tooltip>
      <Dialog modalType="alert">
        <Tooltip content="Restore script style" relationship="label">
          <DialogTrigger disableButtonEnhancement>
            <ToolbarButton
              aria-label="Restore script style"
              disabledFocusable={!canRestore}
              disabled={!canRestore}
              icon={<ArrowResetRegular />}
            />
          </DialogTrigger>
        </Tooltip>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Restore script style?</DialogTitle>
            <DialogContent>
              Rerun the figure script to restore its original appearance.
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button>Cancel</Button>
              </DialogTrigger>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="primary" onClick={onRestore}>
                  Restore script style
                </Button>
              </DialogTrigger>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      <Caption1 className={styles.title}>{figureTitle}</Caption1>
      <span className={styles.grow} />
      <Tooltip content="Canvas grid" relationship="label">
        <ToggleButton
          appearance="subtle"
          aria-label="Canvas grid"
          icon={<GridRegular />}
          disabled={!hasFigure}
          checked={grid}
          onClick={onToggleGrid}
        />
      </Tooltip>
      <Tooltip content="Fit canvas (F)" relationship="label">
        <ToolbarButton
          disabledFocusable={!hasFigure}
          disabled={!hasFigure}
          aria-label="Fit canvas (F)"
          aria-keyshortcuts="f"
          icon={<ArrowAutofitContentRegular />}
          onClick={onFit}
        />
      </Tooltip>
      <ToolbarDivider className={styles.wide} />
      {panelControls}
      <ToolbarDivider className={styles.wide} />
      <ThemeMenu preference={preference} onChooseMode={onChooseMode} />
      <Menu>
        <Tooltip content="Export" relationship="label">
          <MenuTrigger disableButtonEnhancement>
            <ToolbarButton
              disabledFocusable={!hasFigure}
              disabled={!hasFigure}
              aria-label="Export"
              icon={<ArrowDownloadRegular />}
            />
          </MenuTrigger>
        </Tooltip>
        <MenuPopover>
          <MenuList>
            {EXPORT_FORMATS.map((fmt) => (
              <MenuItem
                key={fmt}
                disabled={!formats.includes(fmt)}
                onClick={() => onExport(fmt)}
              >
                {fmt.toUpperCase()}
              </MenuItem>
            ))}
          </MenuList>
        </MenuPopover>
      </Menu>
    </Toolbar>
  );
}
