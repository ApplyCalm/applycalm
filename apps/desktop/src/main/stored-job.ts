// What the workspace keeps of an application whose page the person opens, or whose turn is due.
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { ApplicationNotFound, appliedAtOf, listApplications } from "@applycalm/core/applications";
import { shownMessages, takesPictures } from "@applycalm/core/attachments";
import { listCvs } from "@applycalm/core/cvs";
import { dueTurn, jobFit } from "@applycalm/core/fit";
import { leftOver } from "@applycalm/core/resume";
import { runsOf } from "@applycalm/core/runs";
import { Effect } from "effect";

/** The application `id` as stored, and its runs, the first first. */
export const storedJob = (id: number) =>
  Effect.gen(function* () {
    const found = (yield* listApplications).find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const cvs = (yield* listCvs).map(({ id: cv, name, language, title }) => ({
      id: String(cv),
      name,
      language,
      title,
    }));
    const due = yield* dueTurn(id);
    const left = yield* leftOver(id);
    const messages = yield* shownMessages(id);
    const picked = yield* agentChoiceOf(id);
    return {
      application: found,
      appliedAt: yield* appliedAtOf(id),
      runs: yield* runsOf(id),
      fit: yield* jobFit(id),
      cvs,
      due,
      left,
      messages,
      takesPictures: yield* takesPictures(id),
      picked,
    };
  });
