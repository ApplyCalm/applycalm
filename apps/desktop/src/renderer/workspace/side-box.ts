// The side chat as the page keeps it, per application while the page lives: whether it is open, what
// the person has seen of it, and the box its questions are written in.
import { type Agent, type JobView, MESSAGE_MAX } from "../../shared/job.ts";
import type { SideChatCalls, SideQuestion } from "../../shared/side-chat.ts";
import { sendAsk } from "./ask-send.ts";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { restoredText } from "./picture-draft.ts";

/** The id of the side chat's own field. */
export const SIDE_FIELD = "side-composer";

export interface SideView {
  readonly open: boolean;
  /** The last question whose end the person saw, once the page has read the side chat. */
  readonly seen?: number;
  /** The page asks whether to delete it. */
  readonly deleting?: boolean;
}

const CLOSED: SideView = { open: false };
export const sides = keptStore<SideView>(CLOSED, (side) => !side.open && side.seen === undefined);

/** The key of the draft its box holds, beside the application's own. */
export const sideBox = (application: string): string => `side:${application}`;

const lastEnded = (questions: readonly SideQuestion[]): SideQuestion | undefined =>
  questions.findLast(({ state }) => state !== "working");

/**
 * What the side chat waits for before it may read the posting, the CV and the saved answers: the
 * person's yes to a site, or for the agent to find where to apply, which may need no yes.
 */
export function waitsFor(view: Pick<JobView, "takesPictures" | "application">) {
  if (view.takesPictures) return undefined;
  const { route } = view.application;
  return route === "site" || route === "board" ? "site" : "route";
}

/** The id of the last question that ended, or 0. */
export const endedId = (questions: readonly SideQuestion[]): number =>
  lastEnded(questions)?.id ?? 0;

/**
 * The question whose end is news to a person told of all up to `told`: one the person did not end
 * themselves. Nothing is news before the page has read the side chat once.
 */
export function sideNews(
  questions: readonly SideQuestion[],
  told: number | undefined,
): SideQuestion | undefined {
  const last = lastEnded(questions);
  if (last === undefined || told === undefined || last.id <= told) return undefined;
  return last.state === "answered" || last.state === "failed" ? last : undefined;
}

/** What the closed side chat's button says of it: a question at work, or an end not seen yet. */
export function sideMark(
  questions: readonly SideQuestion[],
  seen: number | undefined,
  unread = false,
): "working" | "new" | undefined {
  // The one at work can have ended since a read that failed.
  if (questions.at(-1)?.state === "working") return unread ? undefined : "working";
  return sideNews(questions, seen) === undefined ? undefined : "new";
}

/** Notes what the person sees of `questions`. What ended before the page first read them is no news. */
export function seeSide(application: string, questions: readonly SideQuestion[]): void {
  const { open, seen } = sides.get(application);
  const last = endedId(questions);
  if ((open || seen === undefined) && seen !== last)
    sides.change(application, (side) => ({ ...side, seen: last }));
  // "Wait for it" is over with the answer, and a later read that fails must not say it again.
  const key = sideBox(application);
  if (questions.at(-1)?.state !== "working" && boxes.get(key).unsent === "sideBusy")
    boxes.change(key, (box) => ({ ...box, unsent: false }));
}

/** An application's side chat, and who answers there unless the person names a model. */
export interface SideOf {
  readonly application: string;
  readonly agent: Agent;
  readonly ask: SideChatCalls["askSideChat"];
}

/** Asks what the side chat's box holds, on the model the person named or the application's agent. */
export async function askSide({ application, agent, ask }: SideOf): Promise<void> {
  const key = sideBox(application);
  const { text: written, asks } = boxes.get(key);
  const text = written.trim();
  if (text === "" || text.length > MESSAGE_MAX) return;
  await sendAsk(key, { text, model: asks ?? { agent } }, ({ to }) =>
    ask({ application, text, to, ...(asks && { agent: asks.agent }) }),
  );
}

/**
 * Opens the side chat with what the person wrote after /side. A question goes at once, unless the
 * side chat holds a draft: the two then wait for the person's own Send.
 */
export async function openSide(
  side: SideOf,
  { text, asks }: Pick<BoxDraft, "text" | "asks"> = { text: "", asks: undefined },
): Promise<void> {
  const { application } = side;
  const key = sideBox(application);
  const { text: written, asks: picked, sending = false } = boxes.get(key);
  // A model picked alone is a draft too, unless it is the one of a question on its way, or the
  // person names another with these words.
  const model = asks === undefined && picked !== undefined && !sending;
  const draft = written.trim() !== "" || model;
  sides.change(application, (now) => ({ ...now, open: true }));
  if (text === "" && asks === undefined) return;
  boxes.change(key, (now) => ({
    ...now,
    text: text === "" ? now.text : restoredText(now.text, text),
    // Its own copy, so the end of a question on its way never takes the model of this one.
    asks: asks ? { ...asks } : draft ? now.asks : undefined,
    unsent: false,
  }));
  if (!draft) await askSide(side);
}

export function closeSide(application: string): void {
  if (sides.get(application).open)
    sides.change(application, (side) => ({ ...side, open: false, deleting: false }));
}

/**
 * Deletes a side chat the person said yes to, with the draft in its box. What they write after that
 * yes stays, however long `clear` waits for a question at work to end. When `clear` fails, the
 * draft comes back before those words.
 */
export async function deleteSide(
  application: string,
  clear: SideChatCalls["clearSideChat"],
): Promise<void> {
  const key = sideBox(application);
  const { text, asks } = boxes.get(key);
  sides.change(application, (side) => ({ ...side, deleting: false }));
  boxes.change(key, (box) => ({ ...box, text: "", asks: undefined, unsent: false }));
  try {
    await clear(application);
  } catch (error) {
    boxes.change(key, (box) => ({
      ...afterDelete(box),
      text: box.text.trim() === "" ? text : restoredText(text, box.text),
      asks: box.asks ?? asks,
    }));
    throw error;
  }
}

/** The box once a delete is over, when a question kept from it can go out again. */
const afterDelete = (box: BoxDraft): BoxDraft =>
  box.unsent === "sideDeleting" ? { ...box, unsent: false } : box;

/** Closes a side chat once it is deleted, unless the person began the next question meanwhile. */
export function closeDeleted(application: string): void {
  const key = sideBox(application);
  const { text, asks } = boxes.get(key);
  if (text.trim() === "" && asks === undefined) closeSide(application);
  boxes.change(key, afterDelete);
}
