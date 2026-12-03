// The answers the person saved on question cards, as the Saved answers page shows them (PRD,
// Screens), and what the page sends to change one. The main process checks each input with these
// schemas (rule 26), and the preload each answer.
import { Schema } from "effect";

/** The longest answer, as on a question card. */
export const ANSWER_TEXT_MAX = 4000;

/** A saved answer, by the id the page knows it by. */
export const SavedAnswerIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,9}$/));

export const SavedAnswerSchema = Schema.Struct({
  id: Schema.String,
  /** The question as a form first asked it. */
  question: Schema.String,
  answer: Schema.String,
  /** The language of the answer's letters. */
  language: Schema.Literals(["en", "ar"]),
  /** When the person last saved or changed it. */
  changedAt: Schema.String,
});
export type SavedAnswer = typeof SavedAnswerSchema.Type;

/** Every saved answer, the one changed last first. */
export const parseSavedAnswers = Schema.decodeUnknownSync(Schema.Array(SavedAnswerSchema));

/** The person's new words for a saved answer. */
export const AnswerEditSchema = Schema.Struct({
  id: SavedAnswerIdSchema,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(ANSWER_TEXT_MAX)),
});
export type AnswerEdit = typeof AnswerEditSchema.Type;
