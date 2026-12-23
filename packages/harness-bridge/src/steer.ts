// The person's words sent into a turn that already works, as T3 Code steers one. A harness can
// take words and end the turn without its agent reading them, so only the harness showing that
// the agent has them counts.
import { randomUUID } from "node:crypto";

/**
 * Sends `words` into the turn at work. Answers when the agent got them, in milliseconds, or
 * nothing when the turn ended or refused them first, so a later turn still has to tell them.
 */
export type Steer = (words: string) => Promise<number | undefined>;

/** The words one turn was sent, each under an id of its own, until the agent has them. */
export function steersOf(
  takesWords: ((steer: Steer) => void) | undefined,
  send: (id: string, words: string) => Promise<unknown>,
) {
  const waiting = new Map<string, (at?: number) => void>();
  let over = false;
  const settle = (id: string, at?: number) => {
    waiting.get(id)?.(at);
    waiting.delete(id);
  };
  const steer: Steer = (words) => {
    if (over) return Promise.resolve(undefined);
    const id = randomUUID();
    const { promise, resolve } = Promise.withResolvers<number | undefined>();
    waiting.set(id, resolve);
    // A harness that refuses the words leaves them for the next turn, which is this answer.
    send(id, words).catch(() => settle(id));
    return promise;
  };
  return {
    /** Tells the run that the turn takes words from now on. */
    open: () => takesWords?.(steer),
    /** The ids of the words not known to be read, the first sent first. */
    waiting: () => [...waiting.keys()],
    read: (id: string, at = Date.now()) => settle(id, at),
    dropped: (id: string) => settle(id),
    /** Ends every wait. A turn calls it before it ends, however it ends. */
    end: () => {
      over = true;
      for (const id of waiting.keys()) settle(id);
    },
  };
}

export type Steers = ReturnType<typeof steersOf>;
