// The change of a message no turn has read yet. As in T3 Code, it is a draft of its own that the
// message box shows, so what the person was writing waits untouched until the change is saved.
import type { QueuedEdit } from "../../shared/job-queued.ts";
import { boxes } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { restoredText } from "./picture-draft.ts";

/** A queued message, named by its number and its time, as the store gives a freed number again. */
export interface QueuedName {
  readonly message: number;
  readonly sentAt: string;
}

/** The message being changed, with the words it was sent with. */
export interface Editing extends QueuedName {
  readonly text: string;
}

export const edits = keptStore<Editing | undefined>(undefined, (edit) => edit === undefined);

/** The key of the draft that holds the change, beside the application's own. */
export const editBox = (application: string): string => `edit:${application}`;

export const isSame = (one: QueuedName, other: QueuedName | undefined): boolean =>
  one.message === other?.message && one.sentAt === other.sentAt;

function hold(application: string, edit: Editing | undefined): void {
  boxes.change(editBox(application), (box) => ({ ...box, text: edit?.text ?? "", unsent: false }));
  edits.change(application, () => edit);
}

/** Whether the box holds a change that another edit would lose. */
export function isChanged(application: string): boolean {
  const edit = edits.get(application);
  const { text, sending } = boxes.get(editBox(application));
  return edit !== undefined && (sending === true || text.trim() !== edit.text);
}

/** Puts a queued message's words in the box, unless the box holds a change not saved yet. */
export function startEdit(application: string, edit: Editing): void {
  if (!isChanged(application)) hold(application, edit);
}

/** Leaves the message as it is queued. */
export const cancelEdit = (application: string): void => hold(application, undefined);

/** Gives a change the agent did not wait for back to the person, after what they were writing. */
function handBack(application: string, text: string): void {
  cancelEdit(application);
  boxes.change(application, (box) => ({
    ...box,
    text: restoredText(box.text, text),
    unsent: "alreadyRead",
  }));
}

/** Saves the change. A message a turn took meanwhile keeps the words the turn read. */
export async function saveEdit(
  application: string,
  text: string,
  save: (edit: QueuedEdit) => Promise<boolean>,
): Promise<void> {
  const edit = edits.get(application);
  if (edit === undefined || text === edit.text) return cancelEdit(application);
  const { message, sentAt } = edit;
  if (await save({ application, message, sentAt, text })) cancelEdit(application);
  else handBack(application, text);
}

/** Lets go of the edit once its message is no longer among the `queued` ones. */
export function editGone(application: string, queued: readonly QueuedName[]): void {
  const edit = edits.get(application);
  if (edit === undefined || queued.some((name) => isSame(name, edit))) return;
  const { text, sending } = boxes.get(editBox(application));
  // A change on its way hears from the store whether it was kept.
  if (sending === true) return;
  if (text.trim() === "" || text.trim() === edit.text) cancelEdit(application);
  else handBack(application, text.trim());
}
