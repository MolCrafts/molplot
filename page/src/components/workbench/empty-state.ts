import { makeStyles, tokens } from "@fluentui/react-components";

export const useEmptyStateStyles = makeStyles({
  canvas: {
    display: "grid",
    justifyItems: "center",
    alignContent: "center",
    gap: tokens.spacingVerticalM,
  },
  rail: {
    display: "grid",
    alignContent: "start",
    justifyItems: "start",
    gap: tokens.spacingVerticalS,
    maxWidth: "72ch",
    padding: tokens.spacingHorizontalL,
    color: tokens.colorNeutralForeground2,
  },
});
