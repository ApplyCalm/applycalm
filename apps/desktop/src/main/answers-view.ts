// The answers the person saved, as the Saved answers page shows them and changes them (PRD,
// Screens). The page knows each answer by a text id, as it knows applications.
import {
  editSavedAnswer,
  type ListedAnswer,
  listSavedAnswers,
  removeSavedAnswer,
} from "@applycalm/core/saved-answers";
import { Effect } from "effect";
import type { AnswerEdit, SavedAnswer } from "../shared/answers.ts";

const shownOf = (answer: ListedAnswer): SavedAnswer => ({
  id: String(answer.id),
  question: answer.question,
  answer: answer.answer,
  language: answer.language,
  changedAt: answer.updatedAt,
});

/** Every saved answer, the one changed last first. */
export const listAnswers = Effect.map(listSavedAnswers, (answers) => answers.map(shownOf));

/** Keeps the person's new words for a saved answer. */
export const editAnswer = ({ id, text }: AnswerEdit) => editSavedAnswer(Number(id), text);

/** Removes a saved answer. */
export const removeAnswer = (id: string) => removeSavedAnswer(Number(id));
