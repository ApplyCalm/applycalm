// The list of messages put aside in each application, and the steps that move one between it and
// the message box. A step that is under way lets no other start, so a second press moves nothing.
import { STASH_MOST, type Stash, type StashedMessage } from "@applycalm/core/stashed-message";
import type { StashCalls } from "../../shared/message-stash.ts";
import { boxes, reads } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { emptied, type PutBlock, putBlock, takeBlock, takenBack } from "./stash.ts";

interface StashState {
  readonly held: Stash;
  /** The list has come from the main process, so an empty one is known to be empty. */
  readonly read: boolean;
  readonly busy: boolean;
  /** The last step was a message put aside, which a screen reader is told of. */
  readonly kept: boolean;
  /** What did not work, until the next step. "fields" is a message with no room for them. */
  readonly problem: "read" | "put" | "drop" | "fields" | undefined;
}

const EMPTY: StashState = {
  held: [],
  read: false,
  busy: false,
  kept: false,
  problem: undefined,
};

export const stashes = keptStore(
  EMPTY,
  ({ read, busy, problem }) => !read && !busy && problem === undefined,
);

/** Why the box's message cannot be put aside in `application` now. */
export const blockOf = (application: string): PutBlock | "full" | undefined =>
  putBlock(boxes.get(application), reads.get(application) > 0) ??
  (stashes.get(application).held.length >= STASH_MOST ? "full" : undefined);

/** Runs one step and keeps the list it answers with, or what failed. The failure goes on. */
async function step(
  application: string,
  problem: StashState["problem"],
  run: () => Promise<Stash>,
): Promise<void> {
  const change = (by: Partial<StashState>) =>
    stashes.change(application, (now) => ({ ...now, ...by }));
  change({ busy: true, kept: false, problem: undefined });
  try {
    change({ held: await run(), read: true, busy: false });
  } catch (error) {
    change({ busy: false, problem });
    throw error;
  }
}

const busy = (application: string): boolean => stashes.get(application).busy;

export async function readNow(application: string, calls: StashCalls): Promise<void> {
  if (!busy(application)) await step(application, "read", () => calls.stashedMessages(application));
}

/** Puts the box's message aside and empties the box once it is kept. */
export async function putNow(application: string, calls: StashCalls): Promise<boolean> {
  if (busy(application) || blockOf(application) !== undefined) return false;
  const { text, fields } = boxes.get(application);
  await step(application, "put", () => calls.putMessageAside({ application, text, fields }));
  boxes.change(application, (now) => emptied(now, { text, fields }));
  stashes.change(application, (now) => ({ ...now, kept: true }));
  return true;
}

/** Puts `message` back into the box and takes it out of the list, both or neither. */
export async function takeNow(
  application: string,
  message: StashedMessage,
  calls: StashCalls,
): Promise<boolean> {
  if (busy(application) || takeBlock(boxes.get(application)) !== undefined) return false;
  const before = boxes.get(application);
  const { box, whole } = takenBack(before, message);
  if (!whole) {
    stashes.change(application, (now) => ({ ...now, kept: false, problem: "fields" }));
    return false;
  }
  boxes.change(application, () => box);
  try {
    await dropNow(application, message.id, calls);
  } catch (error) {
    // The message is still in the list, so a second try would add its words once more.
    boxes.change(application, (now) => (now === box ? before : now));
    throw error;
  }
  return true;
}

export async function dropNow(application: string, id: string, calls: StashCalls): Promise<void> {
  if (busy(application)) return;
  await step(application, "drop", () => calls.dropStashed({ application, id }));
}
