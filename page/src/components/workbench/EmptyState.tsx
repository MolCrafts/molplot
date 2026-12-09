import {
  Body1Strong,
  Button,
  Caption1,
  makeStyles,
  Subtitle2,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  CopyRegular,
  FolderOpenRegular,
  ImageMultipleRegular,
} from "@fluentui/react-icons";
import { useState } from "react";
import { useEmptyStateStyles } from "./empty-state";

const useStyles = makeStyles({
  command: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderRadius: tokens.borderRadiusMedium,
    paddingInlineStart: tokens.spacingHorizontalS,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    fontFamily: tokens.fontFamilyMonospace,
  },
  icon: { fontSize: tokens.fontSizeHero700 },
});
export function EmptyState({
  heading,
  action,
  onAction,
  compact = false,
  onCopyError,
}: {
  heading: string;
  action?: string;
  onAction?: () => void;
  compact?: boolean;
  onCopyError?: (error: string | null) => void;
}) {
  const styles = useEmptyStateStyles(),
    detail = useStyles();
  const [feedback, setFeedback] = useState("");
  const Heading = compact ? Body1Strong : Subtitle2;
  const text = "molplot serve plot.py";
  return (
    <section className={compact ? styles.rail : styles.canvas}>
      {!compact && <ImageMultipleRegular className={detail.icon} />}
      <Heading as="h2">{heading}</Heading>
      {action && (
        <Button
          appearance="primary"
          icon={action === "Open" ? <FolderOpenRegular /> : undefined}
          disabled={!onAction}
          onClick={onAction}
        >
          {action}
        </Button>
      )}
      {onCopyError && (
        <div className={detail.command}>
          <code>{text}</code>
          <Tooltip content="Copy command" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              aria-label="Copy command"
              icon={<CopyRegular />}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  onCopyError(null);
                  setFeedback("Copied");
                } catch (error) {
                  setFeedback("");
                  onCopyError(String(error));
                }
              }}
            />
          </Tooltip>
        </div>
      )}
      {feedback && <Caption1 role="status">{feedback}</Caption1>}
    </section>
  );
}
