// The draft of a message box: its words, its pictures, the lines over them and the reads of its
// files under way, kept per application in the page (kept.ts). A send that fails after the person
// left comes back to its own box, and a picture read after they left joins it.
import type { Mention } from "@applycalm/core/mentions";
import type { PointedField } from "@applycalm/core/message-fields";
import { keptStore } from "./kept.ts";
import type { AskedModel } from "./model-mention.ts";
import type { DraftAttachment } from "./picture-draft.ts";
import type { Refused } from "./use-picture-draft.ts";

export interface Preparing {
  readonly name: string;
  readonly key: string;
  readonly stop: AbortController;
}

export interface BoxDraft {
  readonly sending?: boolean;
  /** A question can come back on screen before its press finishes. */
  readonly pendingAnswer?: "answer" | "blank" | undefined;
  readonly preparing?: Preparing | undefined;
  readonly interrupted: readonly {
    readonly key: string;
    readonly name: string;
    readonly stop?: AbortController;
  }[];
  readonly text: string;
  /** The model the person named with "@", so the message asks a helper on it. */
  readonly asks?: AskedModel | undefined;
  /**
   * The words are on their way to a helper, or a message is on its way back (edit-from.ts), and
   * they stay as they are until the app answers.
   */
  readonly held?: boolean;
  readonly pictures: readonly DraftAttachment[];
  /** The fields of the page the person pointed at for the message. */
  readonly fields: readonly PointedField[];
  /** The applications and the profile's entries the person named with "@". */
  readonly mentions: readonly Mention[];
  /** Why the last files did not all join, until the person attaches, removes or sends again. */
  readonly refused: Refused | undefined;
  /** The file a long paste became, until the draft's files change again. */
  readonly folded?: string | undefined;
  /**
   * The last message was not kept, until the next send. "alreadyRead" is a change to a queued
   * message that came after a turn read it, and "notCleared" a /clear the app did not keep.
   * "notRewound" is an "Edit from here" the app did not take, and `noRoom` what the message it
   * brought back names past the most a message holds. The helper ones say why a message that named
   * a model started no helper. `started` is how many of several links began before one failed. Of the side chat's, "sideBusy" is a question that came while one was
   * at work, and "sideDeleting" one that came while the side chat was being deleted.
   */
  readonly unsent:
    | boolean
    | "agentChanged"
    | "alreadyRead"
    | "notCleared"
    | "notRewound"
    | { readonly noRoom: Pick<BoxDraft, "fields" | "mentions"> }
    | { readonly started: number }
    | "helperLimit"
    | "helperNoRun"
    | "helperChanged"
    | "sideBusy"
    | "sideDeleting";
}

/**
 * Whether the person can name a model. A message on its way may come back into the box, and its
 * words must not find another provider there.
 */
export const takesModel = ({ held = false, sending = false }: BoxDraft): boolean =>
  !held && !sending;

const EMPTY: BoxDraft = {
  text: "",
  pictures: [],
  fields: [],
  mentions: [],
  interrupted: [],
  refused: undefined,
  unsent: false,
};

export const boxes = keptStore(
  EMPTY,
  (box) =>
    box.text === "" &&
    box.asks === undefined &&
    box.pictures.length === 0 &&
    box.fields.length === 0 &&
    box.mentions.length === 0 &&
    box.interrupted.length === 0 &&
    !box.held &&
    !box.sending &&
    !box.preparing &&
    box.refused === undefined &&
    !box.unsent,
);

/** How many reads of files attached to each box are under way. */
export const reads = keptStore<number>(0, (count) => count === 0);
export const waiting = keptStore<number>(0, (count) => count === 0);

// Each batch reads one file at a time. Reserve its place before reading even the header,
// so at most two drafts hold a source of up to 50 MiB each.
const active = new Set<string>();
const MAX_ACTIVE = 2;
const queue = new Set<{ key: string; finish: (start: boolean) => void }>();

// A refused send puts its files back before the next drop counts the available places.
export function setSending(key: string, sending: boolean | "answer" | "blank") {
  const pendingAnswer = typeof sending === "string" ? sending : undefined;
  boxes.change(key, (box) => ({ ...box, sending: sending !== false, pendingAnswer }));
  if (!sending) admitNext();
}

function available(key: string) {
  return !active.has(key) && !boxes.get(key).sending;
}

function admitNext() {
  if (active.size >= MAX_ACTIVE) return;
  for (const entry of queue) {
    if (!available(entry.key)) continue;
    active.add(entry.key);
    entry.finish(true);
    return;
  }
}

function reserve(key: string, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.resolve(false);
  if (active.size < MAX_ACTIVE && available(key)) {
    active.add(key);
    return Promise.resolve(true);
  }
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const entry = {
    key,
    finish: (start: boolean) => {
      signal?.removeEventListener("abort", cancel);
      queue.delete(entry);
      waiting.change(key, (count) => count - 1);
      resolve(start);
    },
  };
  const cancel = () => entry.finish(false);
  signal?.addEventListener("abort", cancel);
  queue.add(entry);
  waiting.change(key, (count) => count + 1);
  return promise;
}

export function cancelWaiting(key: string) {
  for (const entry of queue) if (entry.key === key) entry.finish(false);
}

/**
 * Counts a read of files attached to the box `key` for as long as `step` runs, so the box drawn
 * again after a switch knows of a read begun before it, and its Send waits for the picture.
 */
export async function whileRead<T>(
  key: string,
  step: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T | undefined> {
  reads.change(key, (count) => count + 1);
  const admitted = await reserve(key, signal);
  try {
    if (!admitted || signal?.aborted) return undefined;
    return await step();
  } finally {
    if (admitted) {
      active.delete(key);
      admitNext();
    }
    reads.change(key, (count) => count - 1);
  }
}
