import { Field } from "@base-ui/react/field";
import { type ComponentProps, type ReactNode, useState } from "react";
import { FOCUS } from "./Button.tsx";
import { inputDirection } from "./input-direction.ts";

interface TextFieldProps {
  readonly label: string;
  readonly defaultValue: string;
  /** A line under the field that says what goes in it. */
  readonly description?: string;
  /** A box of several lines, for text the person writes out. */
  readonly multiline?: boolean;
  /** How many lines the box of several lines shows. */
  readonly rows?: number;
  /** The name its value is sent under when the form is read. */
  readonly name?: string;
  /** What is wrong with the value, shown in place of the description. */
  readonly error?: string | undefined;
  /** Words read aloud after the label, which tell this field from another of the same label. */
  readonly detail?: string;
  /** Called with the text after each change. */
  readonly onChange?: (value: string) => void;
  /** Off while something runs that a new value would start over. */
  readonly disabled?: boolean;
  /** The key form can also replace or clear a long paste outside the field's change event. */
  readonly secret?: "empty" | "filled";
  /** The most characters the field takes. */
  readonly maxLength?: number;
  /** Takes the focus as it appears, as in a form the person just opened. */
  readonly focused?: boolean;
  /** A button that belongs to a field of one line, beside it. */
  readonly beside?: ReactNode;
  /** Handlers of the box of several lines, for one that takes files. */
  readonly area?: Pick<ComponentProps<"textarea">, "onPaste" | "onKeyDown">;
}

const BOX = `w-full rounded-control border border-line-strong bg-surface px-3 text-body data-invalid:border-danger disabled:bg-sunken disabled:text-ink-muted ${FOCUS}`;

const KEY_DIRECTION = { empty: undefined, filled: "ltr" } as const;

/** What is wrong with the field, or else what goes in it. */
function Notes({ error, description }: Record<"error" | "description", string | undefined>) {
  if (error !== undefined)
    return (
      <Field.Error match className="text-small text-danger">
        {error}
      </Field.Error>
    );
  if (description === undefined) return null;
  return <Field.Description className="text-small text-ink-muted">{description}</Field.Description>;
}

/** A labelled text field. Its text may be in either language, so it takes its own direction. */
export function TextField({
  label,
  defaultValue,
  description,
  multiline = false,
  rows = 4,
  name,
  error,
  detail,
  onChange,
  disabled = false,
  secret,
  maxLength,
  focused = false,
  beside,
  area,
}: TextFieldProps) {
  const [direction, setDirection] = useState(() => inputDirection(defaultValue));
  const change = (value: string) => {
    if (!secret) setDirection(inputDirection(value));
    onChange?.(value);
  };
  return (
    <Field.Root
      name={name}
      invalid={error !== undefined}
      disabled={disabled}
      className="flex flex-col gap-1"
    >
      <Field.Label className="text-small font-medium">
        {label}
        {detail === undefined ? null : <span className="sr-only"> {detail}</span>}
      </Field.Label>
      {multiline ? (
        <Field.Control
          dir={direction}
          defaultValue={defaultValue}
          onValueChange={change}
          render={<textarea rows={rows} maxLength={maxLength} {...area} />}
          className={`${BOX} resize-y py-2`}
        />
      ) : (
        <div className="flex min-w-0 items-center gap-2">
          <Field.Control
            dir={secret ? KEY_DIRECTION[secret] : direction}
            defaultValue={defaultValue}
            onValueChange={change}
            maxLength={maxLength}
            autoFocus={focused}
            {...(secret ? { type: "password", autoComplete: "off", spellCheck: false } : {})}
            className={`${BOX} h-9 min-w-0`}
          />
          {beside}
        </div>
      )}
      <Notes error={error} description={description} />
    </Field.Root>
  );
}
