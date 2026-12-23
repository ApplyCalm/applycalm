// The person's answer on a question card, kept with the files attached to it or alone.
import { answerQuestion, type GivenAnswer } from "@applycalm/core/questions";
import { keepAnswersFile } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { PicturedAnswer, PicturesAnswer } from "../shared/job-pictures.ts";
import { keptAnswer } from "./job-pictures.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

interface Keeping {
  readonly workspace: Workspace;
  readonly files: { readonly folder: string };
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
}

/** An answer on a card of `application`, with files or without. */
export type Reply = PicturedAnswer | (GivenAnswer & { readonly application: string });

/** Keeps `reply` and answers.json with it, and says why when one of its files refused both. */
export async function keepAnswer(
  { workspace, files, changed }: Keeping,
  answering: OneAtATime,
  reply: Reply,
): Promise<PicturesAnswer> {
  const id = Number(reply.application);
  const alone: PicturesAnswer = { kept: true };
  // Answers are kept one at a time, so answers.json is written from the latest of them. An answer
  // kept when its file is not written shows on its card, as the page reads the card again.
  try {
    return await answering.inTurn(async () => {
      const answer =
        "pictures" in reply
          ? await keptAnswer(workspace, files.folder, reply)
          : await workspace(answerQuestion(id, reply).pipe(Effect.as(alone)));
      if (answer.kept) await workspace(keepAnswersFile(files.folder, id));
      return answer;
    });
  } finally {
    changed(id);
  }
}
