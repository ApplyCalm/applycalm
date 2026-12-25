// What the pages of made-up forms send as they hear an answer, so that a test can tell a save of one
// answer from the whole form at the same address (typed-sends.e2e.ts).
import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

export interface TypedWords {
  readonly typed: readonly { readonly path: string; readonly words: string }[];
  /** Notes a request to /typed once all of it came, then answers it, and gives whether it is one. */
  readonly answerTyped: (
    path: string,
    request: IncomingMessage,
    response: ServerResponse,
  ) => boolean;
}

export function typedWords(): TypedWords {
  const typed: { path: string; words: string }[] = [];
  const note = async (path: string, request: IncomingMessage, response: ServerResponse) => {
    try {
      typed.push({ path, words: await text(request) });
      response.writeHead(204).end();
    } catch {
      // A request its page stopped halfway never came.
      response.destroy();
    }
  };
  return {
    typed,
    answerTyped: (path, request, response) => {
      if (!path.startsWith("/typed/")) return false;
      void note(path, request, response);
      return true;
    },
  };
}
