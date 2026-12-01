import { Field } from "@base-ui/react/field";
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
}

const BOX = `w-full rounded-control border border-line-strong bg-surface px-3 text-body ${FOCUS}`;

/** A labelled text field. Its text may be in either language, so it takes its own direction. */
export function TextField({
  label,
  defaultValue,
  description,
  multiline = false,
  rows = 4,
}: TextFieldProps) {
  return (
    <Field.Root className="flex flex-col gap-1">
      <Field.Label className="text-small font-medium">{label}</Field.Label>
      {multiline ? (
        <Field.Control
          dir="auto"
          defaultValue={defaultValue}
          render={<textarea rows={rows} />}
          className={`${BOX} resize-y py-2`}
        />
      ) : (
        <Field.Control dir="auto" defaultValue={defaultValue} className={`${BOX} h-9`} />
      )}
      {description === undefined ? null : (
        <Field.Description className="text-small text-ink-muted">{description}</Field.Description>
      )}
    </Field.Root>
  );
}
