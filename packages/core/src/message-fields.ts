// The fields of a page the person pointed at for a message (docs/T3_FEATURES.md §3), as the store
// and the app name them. A field is named by what the page asks at it, never by what it holds, so
// no password, ID or birth date the page shows can reach a message.
import { Schema } from "effect";

/** The kinds of field the browser engine names (packages/browser-engine/src/pointed.ts). */
export const FieldKind = Schema.Literals([
  "textbox",
  "searchbox",
  "spinbutton",
  "combobox",
  "listbox",
  "slider",
  "checkbox",
  "radio",
  "switch",
  "radiogroup",
  "group",
  "button",
  "link",
]);
export type FieldKind = typeof FieldKind.Type;

/** The most fields a message names. */
export const FIELDS_MOST = 10;

// The engine cuts a question at 200 characters, each of which can be two units of a string.
const Question = Schema.String.check(Schema.isMaxLength(400));
const Place = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const PointedField = Schema.Struct({
  /** What the page asks at it, in the page's own words, or "" when nothing names it. */
  question: Question,
  kind: FieldKind,
  /** What the group around it asks, when its own words are an answer or ask nothing alone. */
  group: Schema.optionalKey(Question),
  /** Its place among the fields of the page that read the same, and how many there are. */
  nth: Place,
  of: Place,
  /** The page's address without its query. */
  page: Schema.String.check(Schema.isMaxLength(500)),
});
export type PointedField = typeof PointedField.Type;

export const PointedFields = Schema.Array(PointedField).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(FIELDS_MOST),
);

/** The column of `messages` that holds them. */
export const FieldsColumn = Schema.NullOr(Schema.fromJsonString(PointedFields));

/** What the person sent: their words, with the fields they pointed at. */
export interface Written {
  readonly text: string;
  readonly fields?: readonly PointedField[] | undefined;
}

/** The fields of a message as a part of it, and no part of one that has none. */
export const withFields = (fields: readonly PointedField[] | null | undefined) =>
  fields ? { fields } : {};
