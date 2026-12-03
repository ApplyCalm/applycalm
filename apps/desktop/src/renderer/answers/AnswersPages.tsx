import type { AnswerEdit, SavedAnswer } from "../../shared/answers.ts";
import type { Save } from "../profile/use-submit.tsx";
import type { SettingsState } from "../use-settings.ts";
import { AnswerForm, type RemoveAnswer } from "./AnswerForm.tsx";
import { SavedAnswers } from "./SavedAnswers.tsx";

/** How an edit is saved, and how an answer is removed. A preview page does neither. */
export interface AnswerSaves {
  readonly edit: Save<AnswerEdit>;
  readonly remove: RemoveAnswer;
}

interface AnswersPagesProps {
  readonly route: string;
  /** The address after "answers/": an answer's id, then "remove" for its dialog. */
  readonly path: readonly string[];
  readonly state: SettingsState;
  readonly answers: readonly SavedAnswer[];
  readonly saves: AnswerSaves;
  /** The search the list opens with: empty, or one a preview page draws. */
  readonly query: string;
}

/** Saved answers, or the form of one of them, by the address. */
export function AnswersPages({ route, path, state, answers, saves, query }: AnswersPagesProps) {
  const [id, more] = path;
  const answer = answers.find((candidate) => candidate.id === id);
  if (answer === undefined)
    return <SavedAnswers route={route} state={state} answers={answers} query={query} />;
  return (
    <AnswerForm
      route={route}
      state={state}
      answer={answer}
      save={saves.edit}
      remove={saves.remove}
      asked={more === "remove"}
    />
  );
}
