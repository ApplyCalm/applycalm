// Send comments on the CV changes card (docs/T3_FEATURES.md §6): the person's comments go into the
// application's thread, each under the line it is about, and ask the agent for its changes again.
import { NoSuchChange } from "@applycalm/core/tailor";
import { askForChanges } from "@applycalm/core/tailor-ask";
import { Effect } from "effect";
import type { CvAsk } from "../shared/cv-ask.ts";
import type { TailoredCv } from "../shared/tailored-cv.ts";
import { CvChanged, toApprove } from "./cv-approval.ts";
import type { TailoredFiles } from "./cv-approve.ts";

/** Each comment under the card's line it is about, quoted as mail quotes, so it needs no words. */
export const askedWords = (card: TailoredCv, comments: CvAsk["comments"]) => {
  const lines = card.sections.flatMap((section) => section.lines);
  return Effect.map(
    Effect.forEach(comments, ({ index, text }) => {
      const line = lines.find(({ change }) => change?.index === index);
      if (line === undefined) return Effect.fail(new NoSuchChange({ index }));
      const quoted = line.text.split("\n").map((part) => `> ${part}`);
      return Effect.succeed([...quoted, text].join("\n"));
    }),
    (parts) => parts.join("\n\n"),
  );
};

/** Keeps the comments of `ask`, or answers false when the CV changed since the person read it. */
export async function askCvChanges(files: TailoredFiles, ask: CvAsk): Promise<boolean> {
  const application = Number(ask.application);
  const { comments, dropped, revision } = ask;
  const asking = Effect.gen(function* () {
    const { card } = yield* toApprove(application, [], files.messages, revision);
    const words = yield* askedWords(card, comments);
    yield* askForChanges(application, { comments, dropped }, words);
  });
  try {
    await files.workspace(asking);
    return true;
  } catch (error) {
    if (error instanceof CvChanged) return false;
    throw error;
  }
}
