import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Body1Strong,
  Caption1,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import type { ReactNode } from "react";

const useStyles = makeStyles({
  detail: {
    marginInlineStart: "auto",
    minWidth: 0,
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
  return (
    <Accordion collapsible defaultOpenItems={open ? [title] : []}>
      <AccordionItem value={title}>
        <AccordionHeader size="small" button={{ "aria-label": title }}>
          <Body1Strong>{title}</Body1Strong>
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
          {children}
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}
