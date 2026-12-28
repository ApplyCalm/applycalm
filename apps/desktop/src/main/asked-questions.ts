// The questions Your turn shows, read for the applications the page knows to wait with one.
import { askedQuestions } from "@applycalm/core/asked-questions";
import type { AskedQuestion } from "../shared/asked-questions.ts";
import type { Workspace } from "./workspace.ts";

export const askedOf = async (
  workspace: Workspace,
  applications: readonly string[],
): Promise<readonly AskedQuestion[]> => {
  const asked = await workspace(askedQuestions(new Set(applications.map(Number))));
  return asked.map((question) => ({ ...question, application: String(question.application) }));
};
