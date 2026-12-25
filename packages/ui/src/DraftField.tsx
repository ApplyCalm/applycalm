import { Field } from "@base-ui/react/field";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { FOCUS } from "./Button.tsx";
import { inputDirection } from "./input-direction.ts";

interface DraftFieldProps {
  readonly label: string;
  /** The label is read aloud only, where the row's own title says the same. */
  readonly quietLabel?: boolean;
  readonly value: string;
  /** Keeps the text once the person leaves the field or presses Enter. Answers whether it was kept. */
  readonly onCommit: (next: string) => Promise<boolean>;
  /** What is wrong with a text, which then stays in the field and is not kept. */
  readonly faultOf?: (next: string) => string | undefined;
  readonly description?: string | undefined;
  /** What is wrong with the kept value, shown in place of the description. */
  readonly error?: string | undefined;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  /** A value that must not be read off the screen. */
  readonly secret?: boolean;
  /** Takes the focus as it appears, as in a row the person just added. */
  readonly focused?: boolean;
  readonly maxLength?: number;
  readonly name?: string;
  /** A button that belongs to the field, on its line. */
  readonly beside?: ReactNode;
}

const BOX = `h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-body placeholder:text-ink-muted data-invalid:border-danger disabled:bg-sunken disabled:text-ink-muted ${FOCUS}`;

/** The text of the field, what is wrong with it, and how it is kept. */
function useDraft({
  value,
  onCommit,
  faultOf,
}: Pick<DraftFieldProps, "value" | "onCommit" | "faultOf">) {
  const [draft, setDraft] = useState<string>();
  const [fault, setFault] = useState<string>();
  const [last, setLast] = useState(value);
  // A value kept from elsewhere, or as the app wrote it, takes the place of what was typed.
  if (last !== value) {
    setLast(value);
    setDraft(undefined);
    setFault(undefined);
  }
  // Enter keeps the focus, so leaving the field can come while the same text is being kept.
  const keeping = useRef<string>(undefined);
  const commit = async () => {
    if (draft === undefined || draft === keeping.current) return;
    if (draft === value) return setDraft(undefined);
    const wrong = faultOf?.(draft);
    setFault(wrong);
    if (wrong !== undefined) return;
    keeping.current = draft;
    const kept = await onCommit(draft);
    keeping.current = undefined;
    if (kept) setDraft((now) => (now === draft ? undefined : now));
  };
  const change = (next: string) => {
    setDraft(next);
    setFault(undefined);
  };
  return { text: draft ?? value, fault, change, commit };
}

/**
 * A text field with no button of its own to save it, as T3 Code's `DraftInput`. A text that was not
 * kept stays, so the person can put it right or try again.
 */
export function DraftField(props: DraftFieldProps) {
  const { label, description, placeholder, secret = false } = props;
  const { text, fault, change, commit } = useDraft(props);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void commit();
  };
  const error = fault ?? props.error;
  return (
    <Field.Root
      name={props.name}
      invalid={error !== undefined}
      disabled={props.disabled ?? false}
      className="flex min-w-0 flex-col gap-1"
    >
      <Field.Label className={props.quietLabel === true ? "sr-only" : "text-small font-medium"}>
        {label}
      </Field.Label>
      <div className="flex min-w-0 items-center gap-2">
        <Field.Control
          dir={inputDirection(text || (placeholder ?? ""))}
          value={text}
          onValueChange={change}
          onBlur={() => void commit()}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          maxLength={props.maxLength}
          autoFocus={props.focused}
          type={secret ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          className={BOX}
        />
        {props.beside}
      </div>
      {error === undefined ? null : (
        <Field.Error match className="text-small text-danger">
          {error}
        </Field.Error>
      )}
      {description === undefined || error !== undefined ? null : (
        <Field.Description className="text-small text-ink-muted">{description}</Field.Description>
      )}
    </Field.Root>
  );
}
