// The handover brief as an agent beside the turns is told it, a helper's and a side chat's
// (ARCHITECTURE §3.7). The application's own agent got the person's answers for the form, and the
// provider of this one may be another.
import { buildHandoverBrief } from "@applycalm/core/helpers";
import { stillSaved } from "@applycalm/harness-bridge/tools/person-reader";
import { Effect } from "effect";
import { shareableAnswers } from "./mention-private.ts";
import type { Workspace } from "./workspace.ts";

/**
 * Looks for the private answers of `application`, then answers with the read of its brief without
 * them. An answer changed or taken back since is not in it either.
 */
export async function toldHandover(workspace: Workspace, application: number, signal: AbortSignal) {
  const { answeredQuestions } = await workspace(buildHandoverBrief(application));
  const told = await shareableAnswers(answeredQuestions, signal);
  return Effect.map(buildHandoverBrief(application), (brief) => ({
    ...brief,
    answeredQuestions: stillSaved(told, brief.answeredQuestions),
  }));
}
