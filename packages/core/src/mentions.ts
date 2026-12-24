// What the person mentions in a message with "@": another application, or an entry of their profile
// (docs/T3_FEATURES.md §3). A message keeps its number and its name, and none of its facts.
import { Schema } from "effect";

/** The most mentions a message holds. */
export const MENTIONS_MOST = 5;

// The longest name the page takes for an entry, and the longest a job's record holds.
const Name = Schema.String.check(Schema.isMaxLength(200));

export const Mention = Schema.Struct({
  kind: Schema.Literals(["application", "entry"]),
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  /** The role or the entry's title, as the person saw it. */
  title: Name,
  /** The company, or the entry's organisation. */
  org: Name,
  /** The person deleted it, so its names are empty (mention-marks.ts). */
  deleted: Schema.optionalKey(Schema.Literal(true)),
});
export type Mention = typeof Mention.Type;

/** What stays of a mention once the person deleted what it names. */
export const deletedMention = ({ kind, id }: Mention): Mention => ({
  kind,
  id,
  title: "",
  org: "",
  deleted: true,
});

export const Mentions = Schema.Array(Mention).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(MENTIONS_MOST),
);
