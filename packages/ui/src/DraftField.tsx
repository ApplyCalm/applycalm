import { Field } from "@base-ui/react/field";
import { type KeyboardEvent, type ReactNode, type Ref, useRef, useState } from "react";
import { FOCUS } from "./Button.tsx";
import { follow, given, refused, settled, startOf, tried } from "./draft.ts";
import { inputDirection } from "./input-direction.ts";

interface DraftFieldProps {
  readonly label: string;
  /** The label is read aloud only, where the row's own title says the same. */
  readonly quietLabel?: boolean;
  readonly value: string;
  /**
   * Keeps the text once the person leaves the field or presses Enter. Answers whether it was kept,
   * or what is wrong with it, which the field reads aloud for as long as that text stands in it.
   */
  readonly onCommit: (next: string) => Promise<boolean | string>;
  /** What Enter does in place of keeping the text, where a button of its own saves it. */
  readonly onEnter?: () => void;
  /** Hears of the text at each change, before it is kept. */
  readonly onType?: (text: string) => void;
  /** What is wrong with a text, which then stays in the field and is not kept. */
  readonly faultOf?: (next: string) => string | undefined;
  readonly description?: string | undefined;
  /** What is wrong with the kept value, shown in place of the description. */
  readonly error?: string | undefined;
  /** Reads `error` aloud and brings it into view as it appears, for one that a press finds. */
  readonly alerts?: boolean;
  readonly placeholder?: string | undefined;
  readonly disabled?: boolean;
  /** Shows a text that can't be changed here, and still takes the focus. */
  readonly fixed?: boolean;
  /** A value that must not be read off the screen. */
  readonly secret?: boolean;
  /** Takes the focus as it appears, as in a row the person just added. */
  readonly focused?: boolean;
  readonly maxLength?: number;
  readonly name?: string;
  /** A button that belongs to the field, on its line. */
  readonly beside?: ReactNode;
  /** The field itself, for a press elsewhere that sends the person back to it. */
  readonly ref?: Ref<HTMLInputElement>;
}

const BOX = `h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-3 text-body placeholder:text-ink-muted data-invalid:border-danger disabled:bg-sunken disabled:text-ink-muted read-only:bg-sunken read-only:text-ink-muted ${FOCUS}`;

/** A field at the edge of the window has its error past it. */
function showError(node: HTMLElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}

/** The text of the field, what is wrong with it, and how it is kept. */
function useDraft({
  value,
  onCommit,
  faultOf,
}: Pick<DraftFieldProps, "value" | "onCommit" | "faultOf">) {
  const [draft, setDraft] = useState(() => startOf(value));
  const now = follow(draft, value);
  if (now !== draft) setDraft(now);
  // Enter keeps the focus, so leaving the field can come while the same text is being kept.
  const keeping = useRef<{ readonly text: string }>(undefined);
  const commit = async () => {
    const { text } = now;
    if (text === undefined || text === keeping.current?.text) return;
    // While another text is being kept, going back to the value has to be kept after it.
    if (text === value && keeping.current === undefined) return setDraft(startOf(value));
    const wrong = faultOf?.(text);
    setDraft((before) => tried(before, wrong));
    if (wrong !== undefined) return;
    const mine = { text };
    keeping.current = mine;
    const kept = await onCommit(text);
    if (keeping.current === mine) keeping.current = undefined;
    const refusal = typeof kept === "string" ? kept : undefined;
    setDraft((before) => (kept === true ? settled(before, text) : refused(before, text, refusal)));
  };
  const change = (next: string) => setDraft((before) => given(before, next));
  return { text: now.text ?? value, fault: now.fault, refusal: now.refusal, change, commit };
}

/**
 * A text field with no button of its own to save it, as T3 Code's `DraftInput`. A text that was not
 * kept stays, so the person can put it right or try again.
 */
export function DraftField(props: DraftFieldProps) {
  const { label, description, placeholder, secret = false, ref = null } = props;
  const { text, fault, refusal, change, commit } = useDraft(props);
  const onKeyDown = (event: KeyboardEvent) => {
    // Chromium can give the Enter that ends a word of an input method its key code alone.
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (props.onEnter === undefined) void commit();
    else props.onEnter();
  };
  const error = fault ?? refusal ?? props.error;
  const alerts = props.alerts === true || refusal !== undefined;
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
          ref={ref}
          dir={inputDirection(text)}
          value={text}
          onValueChange={(next) => {
            change(next);
            props.onType?.(next);
          }}
          onBlur={() => void commit()}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          readOnly={props.fixed}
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
        <Field.Error
          match
          ref={alerts ? showError : null}
          role={alerts ? "alert" : undefined}
          className="text-small text-danger"
        >
          {error}
        </Field.Error>
      )}
      {description === undefined || error !== undefined ? null : (
        <Field.Description className="text-small text-ink-muted">{description}</Field.Description>
      )}
    </Field.Root>
  );
}
