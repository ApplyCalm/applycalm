// The side chat as the page keeps it, per application while the page lives: whether it is open, what
// the person has seen of it, and the box its questions are written in.
import { type Agent, MESSAGE_MAX } from "../../shared/job.ts";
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

/** What the closed side chat's button says of it: a question at work, or an end not seen yet. */
export function sideMark(
  questions: readonly SideQuestion[],
  seen: number | undefined,
): "working" | "new" | undefined {
  if (questions.at(-1)?.state === "working") return "working";
  const last = lastEnded(questions);
  if (last === undefined || seen === undefined || last.id <= seen) return undefined;
  return last.state === "answered" || last.state === "failed" ? "new" : undefined;
}

/** Notes what the person sees of `questions`. What ended before the page first read them is no news. */
export function seeSide(application: string, questions: readonly SideQuestion[]): void {
  const { open, seen } = sides.get(application);
  const last = lastEnded(questions)?.id ?? 0;
  if ((open || seen === undefined) && seen !== last)
    sides.change(application, (side) => ({ ...side, seen: last }));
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
  const draft = boxes.get(key).text.trim() !== "";
  sides.change(application, (now) => ({ ...now, open: true }));
  if (text === "" && asks === undefined) return;
  boxes.change(key, (now) => ({
    ...now,
    text: text === "" ? now.text : restoredText(now.text, text),
    asks: asks ?? (draft ? now.asks : undefined),
    unsent: false,
  }));
  if (!draft) await askSide(side);
}

export function closeSide(application: string): void {
  if (sides.get(application).open)
    sides.change(application, (side) => ({ ...side, open: false, deleting: false }));
}

/** Closes a deleted side chat, whose draft goes with it. */
export function forgetSide(application: string): void {
  closeSide(application);
  boxes.change(sideBox(application), (box) => ({
    ...box,
    text: "",
    asks: undefined,
    unsent: false,
  }));
}
