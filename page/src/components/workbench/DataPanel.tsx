import {
  createTableColumn,
  DataGrid,
  DataGridBody,
  DataGridCell,
  DataGridHeader,
  DataGridHeaderCell,
  DataGridRow,
  Field,
  makeStyles,
  Select,
  tokens,
} from "@fluentui/react-components";
import { formatScience } from "@/lib/format";
import type { HostResult } from "@/lib/host";
import { EmptyState } from "./EmptyState";

export interface DatumRef {
  nodeId: string;
  index: number;
}
const useStyles = makeStyles({
  headerLabel: { justifyContent: "flex-end" },
  grid: { display: "table", width: "100%", tableLayout: "auto" },
  rows: { display: "table-row-group" },
  row: { display: "table-row" },
  numeric: {
    display: "table-cell",
    textAlign: "right",
    whiteSpace: "nowrap",
    width: "1%",
  },
  flexible: { display: "table-cell", textAlign: "right" },
  data: { display: "grid", gap: tokens.spacingVerticalS, minWidth: 0 },
  records: {
    overflow: "auto",
    maxHeight: "24rem",
    fontVariantNumeric: "tabular-nums",
  },
});
export function DataPanel({
  result,
  selectedId,
  highlighted,
  onExample,
  onSelect,
  onHighlight,
}: {
  result: HostResult;
  onExample?: () => void;
  selectedId: string | null;
  highlighted: DatumRef | null;
  onSelect: (id: string) => void;
  onHighlight: (datum: DatumRef | null) => void;
}) {
  const styles = useStyles();
  const datasets = result.datasets ?? [];
  const active = datasets.find((d) => d.nodeId === selectedId) ?? datasets[0];
  if (!active)
    return (
      <EmptyState
        compact
        heading="No series data"
        action={
          result.scene.engineId === "vega"
            ? "Open figure file"
            : "Open example figure"
        }
        onAction={onExample}
      />
    );
  const items = Array.from(
    { length: active.columns[0]?.values.length ?? 0 },
    (_, index) => index,
  );
  const columns = [
    createTableColumn<number>({
      columnId: "row",
      renderHeaderCell: () => "#",
      renderCell: (i) => i + 1,
    }),
    ...active.columns.map((column, index) =>
      createTableColumn<number>({
        columnId: index,
        renderHeaderCell: () => column.name,
        renderCell: (i) =>
          Number.isFinite(column.values[i])
            ? formatScience(column.values[i])
            : "—",
      }),
    ),
  ];
  return (
    <div className={styles.data}>
      <Field label="Dataset">
        <Select
          appearance="underline"
          value={active.nodeId}
          onChange={(_, d) => {
            onSelect(d.value);
            onHighlight(null);
          }}
        >
          {datasets.map((d) => (
            <option key={d.nodeId} value={d.nodeId}>
              {d.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className={styles.records}>
        <DataGrid
          className={styles.grid}
          aria-label={`${active.label} data points`}
          items={items}
          columns={columns}
          selectionMode="single"
          selectedItems={
            highlighted?.nodeId === active.nodeId ? [highlighted.index] : []
          }
          onSelectionChange={(_, d) => {
            const [index] = d.selectedItems;
            onSelect(active.nodeId);
            onHighlight(
              typeof index === "number"
                ? { nodeId: active.nodeId, index }
                : null,
            );
          }}
        >
          <DataGridHeader className={styles.rows}>
            <DataGridRow className={styles.row} selectionCell={null}>
              {({ renderHeaderCell, columnId }) => (
                <DataGridHeaderCell
                  button={{ className: styles.headerLabel }}
                  className={columnId === 0 ? styles.flexible : styles.numeric}
                >
                  {renderHeaderCell()}
                </DataGridHeaderCell>
              )}
            </DataGridRow>
          </DataGridHeader>
          <DataGridBody<number> className={styles.rows}>
            {({ rowId, item }) => (
              <DataGridRow<number>
                className={styles.row}
                selectionCell={null}
                key={rowId}
              >
                {({ renderCell, columnId }) => (
                  <DataGridCell
                    className={
                      columnId === 0 ? styles.flexible : styles.numeric
                    }
                  >
                    {renderCell(item)}
                  </DataGridCell>
                )}
              </DataGridRow>
            )}
          </DataGridBody>
        </DataGrid>
      </div>
    </div>
  );
}
