import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  makeStyles,
  Tooltip,
  tokens,
  typographyStyles,
} from "@fluentui/react-components";
import { DismissRegular } from "@fluentui/react-icons";
import type { FigureOperation } from "@/lib/figure-session";
import { diagnosticText } from "../../../../core/src/diagnostic-text";

const useStyles = makeStyles({
  bar: {
    gridTemplateAreas: '"icon body details actions"',
    gridTemplateColumns: "auto minmax(0, 1fr) auto auto",
    gridTemplateRows: "auto",
    alignItems: "first baseline",
    paddingInline: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    textAlign: "start",
    overflowWrap: "anywhere",
  },
  header: { gridArea: "details" },
  dismiss: { paddingInlineEnd: 0 },
  row: { gridColumn: "2 / -1", minWidth: 0 },
  detail: {
    margin: 0,
    marginTop: tokens.spacingVerticalXS,
  },
  diagnostic: {
    display: "block",
    whiteSpace: "pre-wrap",
    maxBlockSize: "8lh",
    overflowY: "auto",
    userSelect: "text",
    ...typographyStyles.caption1,
    fontFamily: tokens.fontFamilyMonospace,
  },
});
export function WorkbenchError({
  message,
  detail,
  onDismiss,
}: {
  message: string;
  detail: string;
  onDismiss?: () => void;
}) {
  const styles = useStyles();
  return (
    <Accordion collapsible>
      <AccordionItem value="details">
        <MessageBar
          intent="error"
          role="alert"
          layout="multiline"
          bottomReflowSpacer={null}
          className={styles.bar}
        >
          <MessageBarBody>{message}</MessageBarBody>
          <AccordionHeader
            className={styles.header}
            as="div"
            size="small"
            expandIconPosition="end"
          >
            Details
          </AccordionHeader>
          {onDismiss && (
            <MessageBarActions
              containerAction={{
                className: styles.dismiss,
                children: (
                  <Tooltip content="Dismiss error" relationship="label">
                    <Button
                      appearance="transparent"
                      size="small"
                      icon={<DismissRegular />}
                      aria-label="Dismiss error"
                      onClick={onDismiss}
                    />
                  </Tooltip>
                ),
              }}
            />
          )}
          <div className={styles.row}>
            <AccordionPanel className={styles.detail}>
              <code className={styles.diagnostic}>
                {diagnosticText(detail)}
              </code>
            </AccordionPanel>
          </div>
        </MessageBar>
      </AccordionItem>
    </Accordion>
  );
}
export function figureFailureMessage(
  operation: FigureOperation,
  title: string,
) {
  switch (operation) {
    case "load":
      return `Could not load ${title}.`;
    case "ticks":
      return `Could not update the tick labels on ${title}.`;
    case "style":
      return `Could not apply the requested style to ${title}.`;
    case "redo":
      return `Could not redo the edit to ${title}.`;
    case "undo":
      return `Could not undo the last edit to ${title}.`;
    case "edit":
      return `Could not apply the edit to ${title}.`;
  }
}
