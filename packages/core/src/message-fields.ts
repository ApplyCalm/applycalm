// The fields of a page the person pointed at for a message (docs/T3_FEATURES.md §3), as the store
// and the app name them. A field is named by what the page asks at it, never by what it holds, so
// no password, ID or birth date the page shows can reach a message.
import { Schema } from "effect";
import { type Mention, Mentions } from "./mentions.ts";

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
  /** What the page asks at it, in the page's own words, or "" when only an answer may name it. */
  question: Question,
  kind: FieldKind,
  /** The group it stands in, or the heading over it where several fields read the same. */
  group: Schema.optionalKey(Question),
  /** The heading or region over it, which only tells it from a field of its name on a later step. */
  over: Schema.optionalKey(Question),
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

const WithMentions = Schema.Struct({
  fields: Schema.optionalKey(PointedFields),
  mentions: Mentions,
});

/**
 * The column of `messages` that holds what goes with a message. Fields alone stand in it as
 * earlier builds keep and read them.
 */
export const FieldsColumn = Schema.NullOr(
  Schema.fromJsonString(Schema.Union([PointedFields, WithMentions])),
);

/** What the person sent: their words, the fields they pointed at and what they mentioned. */
export interface Written {
  readonly text: string;
  readonly fields?: readonly PointedField[] | undefined;
  readonly mentions?: readonly Mention[] | undefined;
  /** The name the command line tool gave it, by which its command finds it kept. */
  readonly handed?: string | undefined;
  /**
   * The application whose agent wrote the words, which the person sent on, or 0 once that one is
   * deleted. None for the person's own.
   */
  readonly by?: number | undefined;
}

/** The fields of a message as a part of it, and no part of one that has none. */
export const withFields = (fields: readonly PointedField[] | null | undefined) =>
  fields ? { fields } : {};

/** What the column holds for a message with these, or null for one of words alone. */
export function toColumn({
  fields = [],
  mentions = [],
}: Pick<Written, "fields" | "mentions">): string | null {
  if (mentions.length > 0)
    return JSON.stringify({ ...withFields(fields.length > 0 ? fields : null), mentions });
  return fields.length > 0 ? JSON.stringify(fields) : null;
}

/** The fields and the mentions the column holds, each a part of the message only when it has any. */
export function fromColumn(column: typeof FieldsColumn.Type): {
  readonly fields?: readonly PointedField[];
  readonly mentions?: readonly Mention[];
} {
  if (column === null) return {};
  return "mentions" in column ? column : { fields: column };
}

/** Whose words a message holds, and no part of one the person wrote. */
export const writtenBy = (by: number | null) => (by === null ? {} : { by });
