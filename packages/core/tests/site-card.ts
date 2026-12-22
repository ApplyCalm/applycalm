// The person's answer on the site card that shows now, as its button sends it.
import { Effect } from "effect";
import { answerSite, waitingAsk } from "../src/runs.ts";

/** Answers the card that waits, or a card that never showed when none waits. */
export const answerCard = (
  application: number,
  answer: { readonly domain: string; readonly confirmed: boolean },
) =>
  Effect.gen(function* () {
    const waiting = yield* waitingAsk(application);
    yield* answerSite(application, { ...answer, asked: waiting?.ask.at ?? "" });
  });
