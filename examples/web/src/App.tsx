import {
  Checkbox,
  Field,
  FluentProvider,
  makeStyles,
  Select,
  tokens,
} from "@fluentui/react-components";
import { defineMolplotChart } from "@molcrafts/molplot";
import { createElement, useState } from "react";
import { ProductMark } from "../../../page/src/components/workbench/ProductMark";
import { ThemeMenu } from "../../../page/src/components/workbench/ThemeMenu";
import { useColorMode } from "../../../page/src/hooks/useColorMode";
import { useDocumentTheme } from "../../../page/src/styles/useDocumentTheme";

defineMolplotChart();

const ENERGY_SPEC = JSON.stringify({
  description:
    "Energy decreases from 1.00 to 0.29 arbitrary units across five simulation steps.",
  mark: { type: "line", point: true },
  data: {
    values: [
      { step: 0, energy: 1 },
      { step: 1, energy: 0.66 },
      { step: 2, energy: 0.48 },
      { step: 3, energy: 0.35 },
      { step: 4, energy: 0.29 },
    ],
  },
  encoding: {
    x: {
      field: "step",
      type: "quantitative",
      title: "Simulation step",
    },
    y: {
      field: "energy",
      type: "quantitative",
      title: "Energy (a.u.)",
    },
  },
});

const useStyles = makeStyles({
  bar: {
    height: "40px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: tokens.spacingHorizontalM,
  },
  main: {
    minHeight: "100vh",
    boxSizing: "border-box",
    paddingBlock: tokens.spacingVerticalXXXL,
    paddingInline: tokens.spacingHorizontalXXL,
  },
  column: { maxWidth: "760px", marginInline: "auto" },
  header: { marginBlockEnd: tokens.spacingVerticalXXL },
  heading: {
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold,
    marginBlockStart: tokens.spacingVerticalSNudge,
    marginBlockEnd: tokens.spacingVerticalXS,
  },
  description: { maxWidth: "72ch", color: tokens.colorNeutralForeground2 },
  controls: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: tokens.spacingHorizontalL,
    marginBlockEnd: tokens.spacingVerticalL,
    padding: `${tokens.spacingVerticalMNudge} ${tokens.spacingHorizontalM}`,
    fontSize: tokens.fontSizeBase200,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  figure: {
    padding: tokens.spacingHorizontalSNudge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
  },
  help: {
    maxWidth: "72ch",
    marginBlockStart: tokens.spacingVerticalM,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
  },
});

export function App() {
  const [preset, setPreset] = useState("molplot");
  const { dark, choose, preference } = useColorMode();
  const [interactive, setInteractive] = useState(true);

  const styles = useStyles();
  const theme = useDocumentTheme(dark);

  return (
    <FluentProvider theme={theme}>
      <header className={styles.bar}>
        <ProductMark />
        <ThemeMenu preference={preference} onChooseMode={choose} />
      </header>
      <main className={styles.main}>
        <div className={styles.column}>
          <header className={styles.header}>
            <h1 className={styles.heading}>Chart example</h1>
            <p className={styles.description}>
              Choose a preset to see how it formats the same energy
              measurements.
            </p>
          </header>

          <section className={styles.controls}>
            <Field label="Preset">
              <Select
                appearance="underline"
                value={preset}
                onChange={(_, data) => setPreset(data.value)}
              >
                <option value="molplot">molplot</option>
                <option value="molplot-paper">molplot-paper</option>
              </Select>
            </Field>
            <Checkbox
              label="Interactive chart"
              checked={interactive}
              onChange={(_, data) => setInteractive(data.checked === true)}
            />
          </section>

          <section
            aria-label="Energy by simulation step"
            className={styles.figure}
          >
            {createElement("molplot-chart", {
              "aria-label": "Energy by simulation step",
              preset,
              theme: dark ? "dark" : "light",
              interactive: String(interactive),
              spec: ENERGY_SPEC,
            })}
          </section>

          <p className={styles.help}>
            Drag to pan or scroll over one axis to zoom. Hold Shift while
            scrolling to zoom both axes. Double-click to reset.
          </p>
        </div>
      </main>
    </FluentProvider>
  );
}
