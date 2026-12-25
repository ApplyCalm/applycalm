// What an "Edit from here" set aside of the runs: what the store tells no later turn (core
// message-clear.ts). It goes by the runs and how often each agent had spoken, as a time can't tell.
import type { FeedEvent, JobView } from "../../shared/job.ts";

type Rewinds = Pick<JobView, "clears" | "messages">;
type Run = Pick<JobView["runs"][number], "id" | "events">;
type Mark = { readonly aside: number } | undefined;

const marked = (clear: { readonly id: number } | undefined): Mark => clear && { aside: clear.id };

/** The mark of the word `said` of the agent of `run`, if an edit set it aside. */
export function wordAside({ clears = [] }: Rewinds, run: Run, said: FeedEvent): Mark {
  const words = run.events.filter(({ kind }) => kind === "agent").indexOf(said);
  const isBefore = (place: { readonly run: number; readonly words: number }) =>
    run.id < place.run || (run.id === place.run && words < place.words);
  return marked(clears.find((clear) => clear.from && isBefore(clear) && !isBefore(clear.from)));
}

/** The mark of the line of `run`, if an edit set the run aside from its start. */
export function runAside({ clears = [], messages }: Rewinds, { id }: Run): Mark {
  // One sent into the run leaves the run itself, as it began before.
  const opens = (clear: number) =>
    messages.some((one) => one.clear === clear && one.run === id && one.steeredAt === undefined);
  return marked(
    clears.find(
      ({ id: clear, run: last, from }) =>
        from !== undefined && id <= last && (id > from.run || (id === from.run && opens(clear))),
    ),
  );
}
