import { CutText } from "@applycalm/ui";
import type { FieldWords } from "./use-field-words.ts";

/** A field's name, cut where it does not fit, and its place among equal ones, which never is. */
export function FieldName({ words: { name, place } }: { readonly words: FieldWords }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <CutText text={name} className="min-w-0" />
      {place === "" ? null : <span className="shrink-0">{place}</span>}
    </span>
  );
}
