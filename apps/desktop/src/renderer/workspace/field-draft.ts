// The fields of a page the person pointed at for the message they are writing (use-pointing.ts).
import { FIELDS_MOST, type PointedField } from "@applycalm/core/message-fields";
import type { BoxDraft } from "./box-draft.ts";

/** Names a field among those of a message by all the browser engine tells it apart by. */
export const fieldKey = ({ page, kind, group, over, question, nth }: PointedField): string =>
  JSON.stringify([page, kind, group, over, question, nth]);

function joined(
  first: readonly PointedField[],
  then: readonly PointedField[],
): readonly PointedField[] {
  const held = new Set(first.map(fieldKey));
  return [...first, ...then.filter((field) => !held.has(fieldKey(field)))].slice(0, FIELDS_MOST);
}

/** Adds a field the person picked. One the draft names already, or one past the most, adds none. */
export const withField = (box: BoxDraft, field: PointedField): BoxDraft => ({
  ...box,
  fields: joined(box.fields, [field]),
});

export const withoutField = (box: BoxDraft, field: PointedField): BoxDraft => ({
  ...box,
  fields: box.fields.filter((held) => fieldKey(held) !== fieldKey(field)),
});

/** Puts back the fields of a message that was not kept, before any the person picked since. */
export const fieldsBack = (box: BoxDraft, sent: readonly PointedField[]): BoxDraft => ({
  ...box,
  fields: joined(sent, box.fields),
});
