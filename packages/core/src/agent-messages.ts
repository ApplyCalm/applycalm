// A message the agent of one application wrote for the agent of another (ARCHITECTURE §3.6). It is
// kept only on the person's yes, and then goes the way of one they send there themselves.
import { Data, Effect } from "effect";
import { canWait } from "./attention.ts";
import { keepMessageStarts, whole } from "./messages.ts";

/** Application `id` is out of work, closed or gone, so no turn of it would read a message. */
export class NotAtWork extends Data.TaggedError("NotAtWork")<{ readonly id: number }> {}

/** The words the agent of application `from` wrote for the agent of application `to`. */
export interface SentOn {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

/** Keeps the message, and says whether it starts the turn `to` is due. */
export const sendOn = ({ from, to, text }: SentOn) =>
  whole(
    Effect.gen(function* () {
      if (!(yield* canWait(to))) return yield* new NotAtWork({ id: to });
      return yield* keepMessageStarts(to, { text, by: from });
    }),
  );
