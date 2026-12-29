// Send comments on the CV changes card (docs/T3_FEATURES.md §6): each of the person's comments is
// kept with the line it is about, and they ask the agent for its changes again.
import type { CvApproved } from "@applycalm/core/phone-link/job";
import { NoSuchChange } from "@applycalm/core/tailor";
import { askForChanges, keepSwitches, NoTailoringNow } from "@applycalm/core/tailor-ask";
import { Effect } from "effect";
import type { CvAsk, CvSwitches } from "../shared/cv-ask.ts";
import type { TailoredCv } from "../shared/tailored-cv.ts";
import { toApprove } from "./cv-approval.ts";
import { refusalOf, type TailoredFiles } from "./cv-approve.ts";
import type { JobServices } from "./job-ipc.ts";

/** Each comment with the card's line it is about, which the page shows but does not send. */
const withLines = (card: TailoredCv, comments: CvAsk["comments"]) => {
  const lines = card.sections.flatMap((section) => section.lines);
  return Effect.forEach(comments, ({ index, text }) => {
    const line = lines.find(({ change }) => change?.index === index);
    if (line === undefined) return Effect.fail(new NoSuchChange({ index }));
    return Effect.succeed({ index, line: line.text, text });
  });
};

/**
 * Keeps the comments of `ask`, or answers false when the CV changed since the person read it, or no
 * turn can answer them now, so the card keeps them.
 */
export async function askCvChanges(files: TailoredFiles, ask: CvAsk): Promise<boolean> {
  const application = Number(ask.application);
  const { comments, dropped, revision } = ask;
  const asking = Effect.gen(function* () {
    const { card } = yield* toApprove(application, [], files.messages, revision);
    yield* askForChanges(application, { comments: yield* withLines(card, comments), dropped });
  });
  try {
    await files.workspace(asking);
    return true;
  } catch (error) {
    if (error instanceof NoTailoringNow) return false;
    // One approved meanwhile, or whose entry is kept out now, is no longer what they read either.
    refusalOf(error);
    return false;
  }
}

/**
 * Keeps the switches moved since the comments, and tells the page, as they can move on a phone. It
 * keeps none of changes other than those `revision` names, and says why.
 */
export async function keepCvSwitches(
  { files, changed }: { readonly files: TailoredFiles } & Pick<JobServices, "changed">,
  { application, revision, dropped }: CvSwitches,
): Promise<Exclude<CvApproved, true> | undefined> {
  const id = Number(application);
  const keeping = Effect.gen(function* () {
    if (revision !== undefined) yield* toApprove(id, [], files.messages, revision);
    yield* keepSwitches(id, dropped);
  });
  try {
    await files.workspace(keeping);
  } catch (error) {
    return refusalOf(error);
  }
  changed(id);
  return undefined;
}
