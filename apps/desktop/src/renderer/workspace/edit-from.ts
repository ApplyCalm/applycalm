// "Edit from here" on a message of the person's, as T3 Code rewinds a thread to before a message
// (chatViewSend.ts, `rewindToMessage`): the message comes back into the box, as it was sent.
import type { FeedItem } from "../preview/model.ts";
import { boxes } from "./box-draft.ts";
import { fieldsBack } from "./field-draft.ts";
import { keptStore } from "./kept.ts";
import { mentionsBack } from "./mention-draft.ts";
import { type DraftAttachment, pictureOf, putBackInto, restoredText } from "./picture-draft.ts";
import type { RunActions } from "./run-actions.ts";

type Person = Extract<FeedItem, { kind: "person" }>;
type Readers = Pick<RunActions, "picture" | "documentText">;

/** How often a message came back into each application's box, which takes the keys as one does. */
export const cameBack = keptStore<number>(0, (times) => times === 0);

/** The picture an address of its own bytes draws, as the strip holds it. */
function drawn(name: string, address: string): DraftAttachment | undefined {
  const bytes = Uint8Array.from(atob(address.slice(address.indexOf(",") + 1)), (letter) =>
    letter.charCodeAt(0),
  );
  const picture = pictureOf(name, bytes);
  return "reason" in picture ? undefined : { ...picture, key: crypto.randomUUID(), address };
}

/** The files of a message as a draft holds them, and the names of those that can't be read. */
async function filesOf(item: Person, { picture, documentText }: Readers) {
  const pictures = (item.pictures ?? []).map(async ({ id, name }) => {
    const address = await picture?.(id);
    return { name, file: address ? drawn(name, address) : undefined };
  });
  const documents = (item.documents ?? []).map(async ({ id, name }) => {
    const text = await documentText?.(id);
    if (text === null || text === undefined) return { name, file: undefined };
    const { size } = new Blob([text]);
    return { name, file: { key: crypto.randomUUID(), name, kind: "txt" as const, text, size } };
  });
  const others = (item.otherFiles ?? []).map(({ name }) => ({ name, file: undefined }));
  const read = [...(await Promise.all([...pictures, ...documents])), ...others];
  return {
    files: read.flatMap(({ file }) => file ?? []),
    lost: read.flatMap(({ name, file }) => (file === undefined ? [name] : [])),
  };
}

/**
 * Sets the message and all after it aside, and puts it in the box with its files, fields and
 * mentions. When the app does not, the box says so and stays as it is.
 */
export async function editFrom(
  application: string,
  item: Person,
  actions: Pick<RunActions, "rewind"> & Readers,
): Promise<void> {
  if (item.editFrom === undefined || actions.rewind === undefined) return;
  let done = false;
  try {
    // Read first, so a failure here leaves the message where it is.
    const { files, lost } = await filesOf(item, actions);
    done = await actions.rewind.to(item.editFrom);
    if (!done) return;
    const why = lost.length > 0 && { reason: "readFailed" as const, picture: lost.join(", ") };
    boxes.change(application, (now) => ({
      ...putBackInto(
        mentionsBack(fieldsBack(now, item.fields ?? []), item.mentions ?? []),
        files,
        why || undefined,
      ),
      text: restoredText(now.text, item.text),
      unsent: false,
    }));
    cameBack.change(application, (times) => times + 1);
  } finally {
    // The failure itself rises to the page's console.
    if (!done) boxes.change(application, (now) => ({ ...now, unsent: "notRewound" }));
  }
}
