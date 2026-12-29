// The list of messages put aside in each application, and the steps that move one between it and
// the message box. They run one after another, and a second press while a message moves does nothing.
import { STASH_MOST, type Stash, type StashedMessage } from "@applycalm/core/stashed-message";
import type { StashCalls } from "../../shared/message-stash.ts";
import { boxes, reads } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { withMentions } from "./mention-draft.ts";
import { emptied, type PutBlock, putBlock, takeBlock, takenBack } from "./stash.ts";

interface StashState {
  readonly held: Stash;
  /** The list has come from the main process, so an empty one is known to be empty. */
  readonly read: boolean;
  /** A message is on its way into the list or out of it. A read of the list is not one. */
  readonly busy: boolean;
  /** The last step put a message aside or put deleted ones back, which is said for some seconds. */
  readonly said: "kept" | "back" | undefined;
  /** The messages deleted in the last seconds, which can still be put back. */
  readonly deleted: readonly StashedMessage[];
  /** An undo was pressed and is not over, so they stay until it is. */
  readonly undoing: boolean;
  /** An undo failed on them, so they are offered until they are back, whatever comes after. */
  readonly undoFailed: boolean;
  /** What did not work, until the next step. "fields" is a message with no room for them. */
  readonly problem: "read" | "put" | "drop" | "fields" | "undo" | undefined;
}

const EMPTY: StashState = {
  held: [],
  read: false,
  busy: false,
  said: undefined,
  deleted: [],
  undoing: false,
  undoFailed: false,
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

const set = (application: string, by: Partial<StashState>): void =>
  stashes.change(application, (now) => ({ ...now, ...by }));

/** The last step of each application. Each answers with the list, so no two may overlap. */
const last = new Map<string, Promise<unknown>>();

async function inTurn(application: string, step: () => Promise<void>): Promise<void> {
  const done = (last.get(application) ?? Promise.resolve()).then(step);
  // A step that fails fails its own caller, and the next one still runs. The settling hears the
  // failure of `done`, so the caller gets another promise, which the page reports if none waits.
  const settled = async () => {
    await Promise.allSettled([done]);
    // With no step after it, nothing has to wait for it.
    if (last.get(application) === over) last.delete(application);
  };
  const over = settled();
  last.set(application, over);
  await done;
}

/** Keeps the list `run` answers with, or what failed. The failure goes on. */
async function change(
  application: string,
  problem: StashState["problem"],
  run: () => Promise<Stash>,
): Promise<void> {
  // Try again stands on a failed read, so that one stays while it is read once more.
  const again = problem === "read" && stashes.get(application).problem === problem;
  set(application, { said: undefined, problem: again ? problem : undefined });
  try {
    const held = await run();
    set(application, { held, read: true, ...(again ? { problem: undefined } : {}) });
  } catch (error) {
    set(application, { problem });
    throw error;
  }
}

const busy = (application: string): boolean => stashes.get(application).busy;

/** Runs a step the person pressed for, which no second press starts again meanwhile. */
async function pressed(application: string, step: () => Promise<void>): Promise<void> {
  set(application, { busy: true });
  try {
    await inTurn(application, step);
  } finally {
    set(application, { busy: false });
  }
}

/** The reads that wait their turn, one for each application, as one answers all who ask. */
const waiting = new Map<string, Promise<void>>();

export function readNow(application: string, calls: StashCalls): Promise<void> {
  const before = waiting.get(application);
  if (before !== undefined) return before;
  const read = inTurn(application, () => {
    waiting.delete(application);
    return change(application, "read", () => calls.stashedMessages(application));
  });
  waiting.set(application, read);
  return read;
}

/** Reads the list again when a message of it mentions the application `changed`, as after its delete. */
export async function readIfMentioned(
  application: string,
  changed: string,
  calls: StashCalls,
): Promise<void> {
  const names = ({ mentions = [] }: StashedMessage) =>
    mentions.some(({ kind, id }) => kind === "application" && String(id) === changed);
  if (stashes.get(application).held.some(names)) await readNow(application, calls);
}

/**
 * Reads the list as the menu opens, when it was never read or the last read failed. Another step
 * that failed opens the menu with its own words, which a read would take away.
 */
export async function openNow(application: string, calls: StashCalls): Promise<void> {
  const { read, problem } = stashes.get(application);
  if (!read || problem === "read") await readNow(application, calls);
}

/** Puts the box's message aside and empties the box once it is kept. */
export async function putNow(application: string, calls: StashCalls): Promise<boolean> {
  if (busy(application) || blockOf(application) !== undefined) return false;
  const box = boxes.get(application);
  const { text, fields } = box;
  const draft = { application, text, fields, ...withMentions(box.mentions) };
  await pressed(application, () => change(application, "put", () => calls.putMessageAside(draft)));
  boxes.change(application, (now) => emptied(now, box));
  set(application, { said: "kept" });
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
    set(application, { said: undefined, problem: "fields" });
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

const dropNow = (
  application: string,
  id: string,
  calls: StashCalls,
  dropped = (): void => undefined,
): Promise<void> =>
  pressed(application, async () => {
    await change(application, "drop", () => calls.dropStashed({ application, id }));
    dropped();
  });

/** Deletes `message` and offers to put it back. */
export async function deleteNow(
  application: string,
  message: StashedMessage,
  calls: StashCalls,
): Promise<void> {
  if (busy(application)) return;
  await dropNow(application, message.id, calls, () =>
    stashes.change(application, (now) => ({ ...now, deleted: [...now.deleted, message] })),
  );
}

/**
 * Puts the deleted messages back as the newest ones, each with a new time. The oldest goes first,
 * and what an undo failed on goes before what was deleted later to make room for it.
 */
async function putBack(application: string, calls: StashCalls): Promise<void> {
  const { deleted, undoFailed } = stashes.get(application);
  let left = undoFailed
    ? deleted
    : deleted.toSorted((one, other) => Date.parse(one.at) - Date.parse(other.at));
  try {
    for (const { id: _id, at: _at, ...draft } of left) {
      await change(application, "undo", () => calls.putMessageAside({ application, ...draft }));
      left = left.slice(1);
    }
    set(application, { said: "back" });
  } finally {
    set(application, { deleted: left, undoFailed: left.length > 0 });
  }
}

/** Puts back what was deleted, once the step under way is over, so no press of it is lost. */
export async function undoNow(application: string, calls: StashCalls): Promise<void> {
  const { deleted, undoing } = stashes.get(application);
  if (undoing || deleted.length === 0) return;
  set(application, { undoing: true });
  try {
    await inTurn(application, () => putBack(application, calls));
  } finally {
    set(application, { undoing: false });
  }
}

/** Ends what the last step said and offered. What an undo is asked for or failed on stays. */
export const fade = (application: string): void =>
  stashes.change(application, (now) => ({
    ...now,
    said: undefined,
    deleted: now.undoing || now.undoFailed ? now.deleted : [],
  }));
