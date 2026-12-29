// The person's answer on a question card, kept with the files attached to it or alone.
import { answerQuestion, type GivenAnswer } from "@applycalm/core/questions";
import { keepAnswersFile } from "@applycalm/core/tracking";
import { Effect } from "effect";
import type { PicturedAnswer, PicturesAnswer } from "../shared/job-pictures.ts";
import { keptAnswer, readFiles } from "./job-pictures.ts";
import type { OneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

interface Keeping {
  readonly workspace: Workspace;
  readonly files: { readonly folder: string };
  /** Tells the page that the application's feed changed. */
  readonly changed: (application: number) => void;
  /** Takes what failed beside an answer that was kept. */
  readonly actionFailed: (error: unknown) => void;
}

/** An answer on a card of `application`, with files or without. */
export type Reply = PicturedAnswer | (GivenAnswer & { readonly application: string });

/** Reads the files of `reply` and gives what keeps it with them, or what refused one. */
async function readyToKeep(
  { workspace, files }: Keeping,
  reply: Reply,
): Promise<(() => Promise<PicturesAnswer>) | PicturesAnswer> {
  const id = Number(reply.application);
  const alone: PicturesAnswer = { kept: true };
  if (!("pictures" in reply))
    return () => workspace(answerQuestion(id, reply).pipe(Effect.as(alone)));
  const read = await readFiles(workspace, id, reply.pictures);
  return "files" in read ? () => keptAnswer(workspace, files.folder, reply, read.files) : read;
}

/** Keeps `reply`, and then answers.json with it, and says why when one of its files refused both. */
export async function keepAnswer(
  services: Keeping,
  answering: OneAtATime,
  reply: Reply,
): Promise<PicturesAnswer> {
  const { workspace, files, changed, actionFailed } = services;
  const id = Number(reply.application);
  // Answers are kept one at a time, so answers.json is written from the latest of them. An answer
  // whose file is not written is kept all the same, and the next answer's file has it.
  try {
    // A document may take 15 seconds to read, and holds up no other answer. The store asks again,
    // as it keeps the answer, whether its question still waits and its files still fit.
    const keep = await readyToKeep(services, reply);
    if (typeof keep !== "function") return keep;
    return await answering.inTurn(async () => {
      const answer = await keep();
      if (answer.kept) await workspace(keepAnswersFile(files.folder, id)).catch(actionFailed);
      return answer;
    });
  } finally {
    changed(id);
  }
}
