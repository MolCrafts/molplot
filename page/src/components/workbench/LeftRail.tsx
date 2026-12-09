import {
  Caption1,
  makeStyles,
  Tab,
  TabList,
  ToggleButton,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { DiamondRegular, ImageMultipleRegular } from "@fluentui/react-icons";
import { type JSX, useState } from "react";
import { ElementsPanel } from "@/components/workbench/ElementsPanel";
import { figurePaper } from "@/lib/figure-colors";
import { formatFigureSize } from "@/lib/format";
import { exportUrl, type FigureItem, type HostResult } from "@/lib/host";
import { MM_PER_INCH } from "@/lib/units";

export type LeftTab = "figures" | "elements";

export function LeftRail({
  tab,
  onTabChange,
  result,
  selectedId,
  onSelect,
  figures,
  figureId,
  onSelectFigure,
}: {
  tab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  result: HostResult | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  figures: FigureItem[];
  figureId: string | null;
  onSelectFigure: (id: string) => void;
}): JSX.Element {
  const styles = useStyles();

  return (
    <>
      <TabList
        aria-label="Figure navigation"
        size="small"
        selectedValue={tab}
        onTabSelect={(_, d) => onTabChange(d.value as LeftTab)}
      >
        <Tooltip content="Figures" relationship="label">
          <Tab
            aria-label="Figures"
            value="figures"
            id="figures-tab"
            aria-controls="figure-navigation"
            icon={<ImageMultipleRegular />}
          />
        </Tooltip>
        <Tooltip content="Elements" relationship="label">
          <Tab
            aria-label="Elements"
            value="elements"
            id="elements-tab"
            aria-controls="figure-navigation"
            icon={<DiamondRegular />}
          />
        </Tooltip>
      </TabList>
      <div
        role="tabpanel"
        id="figure-navigation"
        aria-labelledby={`${tab}-tab`}
        className={styles.content}
      >
        {tab === "figures" ? (
          <nav aria-label="Figures" className={styles.figures}>
            {figures.map((figure, index) => (
              <ToggleButton
                appearance="subtle"
                checked={figure.id === figureId}
                aria-current={figure.id === figureId ? "page" : undefined}
                key={figure.id}
                onClick={() => onSelectFigure(figure.id)}
              >
                <Thumbnail figure={figure} number={index + 1} />
              </ToggleButton>
            ))}
          </nav>
        ) : result ? (
          <ElementsPanel
            result={result}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ) : null}
      </div>
    </>
  );
}
function Thumbnail({ figure, number }: { figure: FigureItem; number: number }) {
  const styles = useStyles();
  const [size, setSize] = useState("");
  return (
    <span className={styles.preview}>
      <img
        className={styles.thumbnail}
        src={
          figure.thumbnail ??
          exportUrl("svg", figure.revision, false, figure.id)
        }
        alt=""
        loading="lazy"
        onLoad={({ currentTarget: image }) =>
          setSize(
            formatFigureSize(
              (image.naturalWidth * MM_PER_INCH) / 96,
              (image.naturalHeight * MM_PER_INCH) / 96,
            ),
          )
        }
      />
      <span className={styles.legend}>
        <Caption1>
          {number} {figure.title}
        </Caption1>
        <Caption1>{size}</Caption1>
      </span>
    </span>
  );
}
const useStyles = makeStyles({
  content: { padding: tokens.spacingHorizontalS },
  figures: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: tokens.spacingVerticalXS,
    width: "100%",
    minWidth: 0,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  preview: {
    display: "grid",
    gap: tokens.spacingVerticalXS,
    textAlign: "left",
    width: "100%",
  },
  legend: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalS,
    flexWrap: "wrap",
  },
  thumbnail: {
    width: "100%",
    objectFit: "contain",
    backgroundColor: figurePaper,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    boxSizing: "border-box",
  },
});
