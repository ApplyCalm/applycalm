import { Field } from "@base-ui/react/field";
import { useState } from "react";
import { FOCUS } from "./Button.tsx";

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
}

const BOX = `w-full rounded-control border border-line-strong bg-surface px-3 text-body data-invalid:border-danger disabled:bg-sunken disabled:text-ink-muted ${FOCUS}`;

// Chromium starts an empty dir="auto" field on the left even when its placeholder is Arabic.
function fieldDirection(empty: boolean, secret: TextFieldProps["secret"]) {
  if (secret !== undefined) return secret === "filled" ? "ltr" : undefined;
  return empty ? undefined : "auto";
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
}: TextFieldProps) {
  const [empty, setEmpty] = useState(defaultValue === "");
  const direction = fieldDirection(empty, secret);
  const change = (value: string) => {
    setEmpty(value === "");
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
          render={<textarea rows={rows} />}
          className={`${BOX} resize-y py-2`}
        />
      ) : (
        <Field.Control
          dir={direction}
          defaultValue={defaultValue}
          onValueChange={change}
          maxLength={maxLength}
          {...(secret ? { type: "password", autoComplete: "off", spellCheck: false } : {})}
          className={`${BOX} h-9`}
        />
      )}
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
