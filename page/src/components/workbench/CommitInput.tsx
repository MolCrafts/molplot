import {
  Input,
  type InputProps,
  makeStyles,
  mergeClasses,
  Textarea,
  type TextareaProps,
} from "@fluentui/react-components";
import {
  type ChangeEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

type Controlled =
  | "value"
  | "defaultValue"
  | "onChange"
  | "onBlur"
  | "onKeyDown";
type CommitInputProps = {
  value: string;
  onCommit: (value: string) => Promise<boolean | string>;
} & (
  | ({ multiline?: false } & Omit<InputProps, Controlled>)
  | ({ multiline: true } & Omit<TextareaProps, Controlled>)
);

const useStyles = makeStyles({
  input: { minWidth: 0, maxWidth: "100%", boxSizing: "border-box" },
  list: {
    fieldSizing: "content",
    minHeight: 0,
    height: "auto",
    maxHeight: "none",
    minWidth: 0,
  },
});

/** Text draft with one commit per edit and rollback after a rejected command. */
export function CommitInput({ value, onCommit, ...props }: CommitInputProps) {
  const styles = useStyles();
  const [draft, setDraft] = useState(value);
  const beforeEdit = useRef<string | null>(null);
  const pending = useRef<number | null>(null);
  const generation = useRef(0);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (beforeEdit.current === null && pending.current === null)
      setDraft(value);
  }, [value]);

  const commit = async () => {
    const start = beforeEdit.current;
    beforeEdit.current = null;
    if (start === null) return;
    if (draft === start) {
      if (pending.current === null) setDraft(value);
      return;
    }
    const current = generation.current;
    pending.current = current;
    const ok = await onCommit(draft);
    if (pending.current === current) pending.current = null;
    if (current === generation.current) {
      setDraft(typeof ok === "string" ? ok : latest.current);
    }
  };

  const editing = {
    value: draft,
    onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
      generation.current += 1;
      beforeEdit.current ??= draft;
      setDraft(event.target.value);
    },
    onBlur: () => void commit(),
    onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
      if (event.key === "Enter" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        void commit();
      } else if (event.key === "Escape") {
        generation.current += 1;
        beforeEdit.current = null;
        pending.current = null;
        setDraft(value);
      }
    },
  };
  if (props.multiline) {
    const { multiline, ...field } = props;
    return (
      <Textarea
        appearance="filled-darker"
        {...field}
        {...editing}
        rows={1}
        textarea={{ className: styles.list }}
      />
    );
  }
  const { multiline, ...field } = props;
  return (
    <Input
      {...field}
      root={{ "aria-disabled": field.disabled || undefined }}
      appearance="underline"
      className={mergeClasses(styles.input, field.className)}
      {...editing}
    />
  );
}
