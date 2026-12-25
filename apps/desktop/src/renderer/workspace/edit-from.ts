// "Edit from here" on a message of the person's, as T3 Code rewinds a thread to before a message
// (chatViewSend.ts, `rewindToMessage`): the message comes back into the box, as it was sent.
import type { FeedItem } from "../preview/model.ts";
import { type BoxDraft, boxes, reads, setSending } from "./box-draft.ts";
import { keptStore } from "./kept.ts";
import { type DraftAttachment, pictureOf } from "./picture-draft.ts";
import type { RunActions } from "./run-actions.ts";
import { takeBlock, takenBack } from "./stash.ts";

type Person = Extract<FeedItem, { kind: "person" }>;
type Readers = Pick<RunActions, "picture" | "documentText">;

/** How often each application's box was held for a message and let go, which then takes the keys. */
export const cameBack = keptStore<number>(0, (times) => times === 0);

/** The picture an address of its own bytes draws, as the strip holds it. */
function drawn(name: string, address: string): DraftAttachment | undefined {
  const bytes = Uint8Array.from(atob(address.slice(address.indexOf(",") + 1)), (letter) =>
    letter.charCodeAt(0),
  );
  const picture = pictureOf(name, bytes);
  return "reason" in picture ? undefined : { ...picture, key: crypto.randomUUID(), address };
}

/** What `reading` gives, or nothing when it fails, as the box then names the file it is about. */
const orNothing = async (reading: Promise<string | null> | undefined) => {
  const [read] = await Promise.allSettled([reading]);
  return read.status === "fulfilled" ? (read.value ?? undefined) : undefined;
};

/** The files of a message as a draft holds them, and the names of those that can't be read. */
async function filesOf(item: Person, { picture, documentText }: Readers) {
  const pictures = (item.pictures ?? []).map(async ({ id, name }) => {
    const address = await orNothing(picture?.(id));
    return { name, file: address === undefined ? undefined : drawn(name, address) };
  });
  const documents = (item.documents ?? []).map(async ({ id, name }) => {
    const text = await orNothing(documentText?.(id));
    if (text === undefined) return { name, file: undefined };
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

/** The box with the message and its files after what it holds, and what of it can't come back. */
function withMessage(
  now: BoxDraft,
  item: Person,
  { files, lost }: Awaited<ReturnType<typeof filesOf>>,
) {
  const { text, fields = [], mentions = [] } = item;
  const { box, whole, noRoom } = takenBack(now, { text, fields, mentions });
  const refused = { reason: "readFailed" as const, picture: lost.join(", ") };
  return {
    ...box,
    pictures: [...box.pictures, ...files],
    refused: lost.length > 0 ? refused : box.refused,
    unsent: whole ? false : { noRoom },
  };
}

/**
 * Sets the message and all after it aside, and puts it in the box with its files, fields and
 * mentions. When the app does not, the box says so and stays as it is. The box is held meanwhile,
 * so nothing is sent from it or joins it, and a file still read into it keeps the message away.
 */
export async function editFrom(
  application: string,
  item: Person,
  actions: Pick<RunActions, "rewind"> & Readers,
): Promise<void> {
  const { rewind } = actions;
  const blocked = takeBlock(boxes.get(application)) !== undefined || reads.get(application) > 0;
  if (item.editFrom === undefined || rewind === undefined || blocked) return;
  boxes.change(application, (now) => ({ ...now, held: true }));
  setSending(application, true);
  let done = false;
  try {
    // First, so a message that comes from elsewhere while the files are read is not set aside.
    done = await rewind.to(item.editFrom);
    const read = done && (await filesOf(item, actions));
    if (read) boxes.change(application, (now) => withMessage(now, item, read));
  } finally {
    // The failure itself rises to the page's console.
    const left = done ? {} : { unsent: "notRewound" as const };
    boxes.change(application, (now) => ({ ...now, held: false, ...left }));
    setSending(application, false);
    cameBack.change(application, (times) => times + 1);
  }
}
