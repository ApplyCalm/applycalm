// The questions several applications wait with, each with what it shares with the same question of
// another form (DESIGN.md, Your turn). It is worked out anew at each read and kept nowhere, as a
// question joins others only for as long as they wait too.
import { Effect } from "effect";
import { listApplications } from "./applications.ts";
import { waitingQuestions } from "./questions.ts";
import { questionKey } from "./same-question.ts";

/** Every question of `applications` that waits for the person, the one asked first first. */
export const askedQuestions = (applications: ReadonlySet<number>) =>
  Effect.gen(function* () {
    const jobs = (yield* listApplications)
      .filter(({ id }) => applications.has(id))
      .map((job) => ({ ...job, role: job.roleTitle }));
    const asked = yield* Effect.forEach(jobs, ({ id, language }) =>
      Effect.map(waitingQuestions(id), (questions) =>
        questions.map(({ number, at, question, draft, original, options, yesNo, saveable }) => {
          const same = questionKey({ question, options, yesNo, saveable, language }, jobs);
          return {
            application: id,
            number,
            at,
            question,
            draft,
            ...(original === undefined ? {} : { original }),
            ...(options === undefined ? {} : { options }),
            ...(same === undefined ? {} : { same }),
          };
        }),
      ),
    );
    return asked.flat().toSorted((a, b) => a.at.localeCompare(b.at));
  });
