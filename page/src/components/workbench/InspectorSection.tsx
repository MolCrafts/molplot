import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Body1,
  Body1Strong,
  Caption1,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { createContext, type ReactNode, useContext } from "react";

/** Nested sections read as subsections: regular weight under a strong title. */
const Nested = createContext(false);

const useStyles = makeStyles({
  // The title keeps one line; a long detail (a script name) truncates instead.
  title: { flexShrink: 0, whiteSpace: "nowrap" },
  detail: {
    flex: "1 1 0",
    minWidth: 0,
    marginInlineStart: tokens.spacingHorizontalS,
    textAlign: "end",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: tokens.fontFamilyMonospace,
  },
  fields: {
    display: "grid",
    gap: tokens.spacingVerticalS,
    marginInline: tokens.spacingHorizontalS,
    paddingBottom: tokens.spacingVerticalM,
    minWidth: 0,
    "& > *": { minWidth: 0 },
  },
});
export function InspectorSection({
  title,
  children,
  open = false,
  columns = 1,
  detail,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
  columns?: 1 | 2;
  detail?: string;
}) {
  const styles = useStyles();
  const nested = useContext(Nested);
  const Title = nested ? Body1 : Body1Strong;
  return (
    <Accordion collapsible defaultOpenItems={open ? [title] : []}>
      <AccordionItem value={title}>
        <AccordionHeader size="small" button={{ "aria-label": title }}>
          <Title className={styles.title}>{title}</Title>
          {detail && (
            <Caption1 title={detail} className={styles.detail}>
              {detail}
            </Caption1>
          )}
        </AccordionHeader>
        <AccordionPanel
          role="region"
          aria-label={title}
          className={styles.fields}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          <Nested.Provider value={true}>{children}</Nested.Provider>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}
