import {
  Field,
  MessageBar,
  MessageBarBody,
  makeStyles,
  Select,
  tokens,
} from "@fluentui/react-components";
import type { JSX } from "react";
import { useState } from "react";
import type {
  CustomRc,
  StyleCommand,
  StyleSource,
  StyleState,
} from "@/lib/host";
import { CustomRcForm } from "./presets/CustomRcForm";

export function PresetPanel({
  style,
  applying,
  onApplyStyle,
}: {
  style: StyleState;
  applying: boolean;
  onApplyStyle: (command: StyleCommand) => Promise<boolean>;
}): JSX.Element {
  const styles = useStyles();
  const [unavailableSource, setUnavailableSource] = useState<string | null>(
    null,
  );
  const picked = unavailableSource ?? style.current.source;
  const source = style.sources.find((item) => item.id === picked);
  const unavailable = source != null && !source.available;
  const showStyles =
    source != null &&
    source.id !== "script" &&
    source.id !== "custom" &&
    source.styles.length > 0;

  const applyNamed = async (nextSource: StyleSource, name: string) => {
    setUnavailableSource(nextSource.available ? null : nextSource.id);
    if (nextSource.available)
      await onApplyStyle({
        type: "style",
        source: nextSource.id,
        name,
      });
  };
  const commitRc = (patch: Partial<CustomRc>) =>
    onApplyStyle({
      type: "style",
      source: "custom",
      name: "custom",
      rc: patch,
    });

  return (
    <div className={styles.inspector}>
      <section className={styles.identity} aria-label="Preset">
        <Field label="Source">
          <Select
            appearance="underline"
            value={picked}
            disabled={applying}
            onChange={(_, { value }) => {
              const next = style.sources.find((item) => item.id === value);
              if (!next) return;
              const name = next.styles[0]?.id ?? value;
              applyNamed(next, name);
            }}
          >
            {style.sources.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        {showStyles ? (
          <Field label="Style">
            <Select
              appearance="underline"
              value={style.current.name}
              disabled={applying || unavailable}
              onChange={(_, { value }) => {
                if (source) applyNamed(source, value);
              }}
            >
              {source.styles.map((item) => (
                <option key={item.id} value={item.id} disabled={unavailable}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {source?.hint ? (
          <MessageBar intent="warning" layout="multiline">
            <MessageBarBody>{source.hint}</MessageBarBody>
          </MessageBar>
        ) : null}
      </section>
      {picked === "custom" ? (
        <CustomRcForm
          rc={style.rc}
          disabled={applying}
          latex={style.latex}
          onCommit={commitRc}
        />
      ) : null}
    </div>
  );
}

const useStyles = makeStyles({
  inspector: {
    display: "flex",
    flexDirection: "column",
    padding: tokens.spacingHorizontalS,
  },
  identity: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gap: tokens.spacingVerticalXS,
    padding: tokens.spacingHorizontalS,
  },
});
