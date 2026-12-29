// Since when something waits on the person, for the phone's list of it. It is read from the events
// that attention.ts found it by, so it stays the same for as long as the same thing waits.
import { Effect } from "effect";
import type { Attention } from "./attention.ts";
import { helpersOf } from "./helpers.ts";
import { lastWord } from "./page-waits.ts";
import { waitingQuestions } from "./questions.ts";
import type { RunEvent } from "./run-events.ts";
import { runsOf } from "./runs.ts";

/** The events of a run whose last one began the wait, by the first word of its key. */
const BEGAN: ReadonlyMap<string, readonly RunEvent["kind"][]> = new Map([
  ["site", ["site"]],
  // A card that was skipped waits since the person took the job up again, which no event says.
  ["fit", ["fit", "skip"]],
  ["cvChanges", ["tailor"]],
  ["made", ["pack", "emailDraft"]],
]);

/** The event of `events`, the run that the key of a wait names, that the wait began with. */
const beganIn = (
  application: number,
  events: readonly RunEvent[],
  [what, , on]: readonly string[],
) =>
  Effect.gen(function* () {
    if (what === "question") {
      const waiting = new Set((yield* waitingQuestions(application)).map(({ number }) => number));
      return events.find((event) => event.kind === "question" && waiting.has(event.number));
    }
    if (what === "approval")
      return events.find((event) => event.kind === "approval" && String(event.number) === on);
    if (what === "ended") return lastWord(events);
    const kinds = BEGAN.get(what ?? "") ?? [];
    const last = events.findLast(({ kind }) => kinds.includes(kind));
    return last?.kind === "skip" ? undefined : last;
  });

/** Since when `waits` is on the person in `application`, or undefined where no event says it. */
export const sinceOf = (application: number, { key }: Attention) =>
  Effect.gen(function* () {
    const words = key.split(":");
    const [what, id, ...time] = words;
    if (what === "handoff" || what === "corrected") return time.join(":");
    if (what === "helper")
      return (yield* helpersOf(application)).find((helper) => String(helper.id) === id)?.startedAt;
    const runs = yield* runsOf(application);
    if (what === "held") {
      const events = runs.flatMap((run) => run.events);
      return events.findLast((event) => event.kind === "held" && event.form === id)?.at;
    }
    const events = runs.find((run) => String(run.id) === id)?.events ?? [];
    return (yield* beganIn(application, events, words))?.at;
  });
