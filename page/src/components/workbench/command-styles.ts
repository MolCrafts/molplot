import { makeStyles, tokens } from "@fluentui/react-components";
export const useCommandStyles = makeStyles({
  commands: {
    flex: "1 1 0",
    minWidth: 0,
    gap: tokens.spacingHorizontalXS,
    padding: 0,
    "@media (max-width:560px)": { gap: 0 },
  },
  grow: { flexGrow: 1 },
  title: {
    position: "absolute",
    left: "50%",
    transform: "translateX(-50%)",
    maxWidth: "26%",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    color: tokens.colorNeutralForeground2,
    "@media (max-width:800px)": { display: "none" },
  },
  wide: { "@media (max-width:560px)": { display: "none" } },
  compact: {
    display: "none",
    "@media (max-width:560px)": { display: "inline-flex" },
  },
});
