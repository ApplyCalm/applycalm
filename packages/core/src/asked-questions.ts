// The questions several applications wait with, each with what it shares with the same question of
// another form (DESIGN.md, Your turn). It is worked out anew at each read and kept nowhere, as a
// question joins others only for as long as they wait too.
import { Effect } from "effect";
import { listApplications } from "./applications.ts";
import { namesOfJobs } from "./own-question.ts";
import { waitingQuestions } from "./questions.ts";
import { questionKey } from "./same-question.ts";

/**
 * `asked`, where only the first of several equal questions of one application joins those of others,
 * as one answer goes to a form once. The next can join once that one has its answer.
 */
function onceForEach<Q extends { readonly application: number; readonly same?: string }>(
  asked: readonly Q[],
): readonly (Omit<Q, "same"> & { readonly same?: string })[] {
  const joined = new Set<string>();
  return asked.map((one) => {
    const { same, ...alone } = one;
    if (same === undefined) return one;
    const key = `${String(one.application)} ${same}`;
    if (joined.has(key)) return alone;
    joined.add(key);
    return one;
  });
}

/** Every question of `applications` that waits for the person, the one asked first first. */
export const askedQuestions = (applications: ReadonlySet<number>) =>
  Effect.gen(function* () {
    const jobs = (yield* listApplications).filter(({ id }) => applications.has(id));
    const names = namesOfJobs(jobs.map((job) => ({ ...job, role: job.roleTitle })));
    const asked = yield* Effect.forEach(jobs, ({ id, language }) =>
      Effect.map(waitingQuestions(id), (questions) =>
        questions.map((card) => {
          const { number, at, question, draft, original, options, yesNo, saveable } = card;
          const same = card.optionalDemographic
            ? undefined
            : questionKey({ question, options, yesNo, saveable, language }, names);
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
    return onceForEach(asked.flat()).toSorted((a, b) => a.at.localeCompare(b.at));
  });
