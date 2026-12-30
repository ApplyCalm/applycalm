// The words a Yes or No on a held question is kept in (Question 79). They come from the app's own
// message files, so the answer reads in the language of the question it answers.
import type { GivenAnswer } from "@applycalm/core/questions";
import ar from "../../locales/ar/app.json";
import en from "../../locales/en/app.json";
import type { QuestionAnswer } from "../shared/job.ts";

const WORDS = {
  en: { yes: en.question.yes, no: en.question.no },
  ar: { yes: ar.question.yes, no: ar.question.no },
};

/** The person's answer as storage takes it: their words, or a Yes or No with the words for it. */
export function givenAnswer(answer: QuestionAnswer): GivenAnswer {
  if ("blank" in answer) return { number: answer.number, blank: true };
  const { number, save } = answer;
  return "choice" in answer
    ? { number, save, choice: answer.choice, words: WORDS }
    : { number, save, text: answer.text };
}
