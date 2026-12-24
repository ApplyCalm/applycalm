// The messages the person put aside in an application, in a file beside its pictures. It goes with
// the application when it is deleted, and with the workspace when it is copied. No turn reads it.
import { randomUUID } from "node:crypto";
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Schema } from "effect";
import { folderThere, prepareFolder } from "./attachment-file.ts";
import { folderOf } from "./attachments.ts";
import type { Mark } from "./mention-marks.ts";
import { isMissing, writePrivateFile } from "./private-file.ts";
import { Stash, STASH_MOST, type StashedDraft } from "./stashed-message.ts";

const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Stash));

const fileOf = (workspace: string, application: number) =>
  join(folderOf(workspace, application), "stash.json");

/** Swaps the whole file in, so a crash leaves the old one or the new one and no half. */
async function write(workspace: string, application: number, stash: Stash): Promise<Stash> {
  const file = fileOf(workspace, application);
  const part = `${file}.part`;
  if (stash.length === 0) {
    if (!folderThere(workspace, folderOf(workspace, application))) return stash;
    // A write a crash cut short may hold words the person took out.
    await rm(part, { force: true });
    await rm(file, { force: true });
    return stash;
  }
  prepareFolder(workspace, folderOf(workspace, application));
  await writePrivateFile(part, JSON.stringify(stash), { flush: true });
  await rename(part, file);
  return stash;
}

/** What is put aside in `application`, the newest first. It fails on a file it cannot read. */
export async function readStash(workspace: string, application: number): Promise<Stash> {
  let text: string;
  try {
    text = await readFile(fileOf(workspace, application), "utf8");
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  return parse(text);
}

/** Marks what the person deleted in what is put aside in `application`, and answers with the stash. */
export async function markStash(
  workspace: string,
  application: number,
  mark: Mark,
): Promise<Stash> {
  const stash = await readStash(workspace, application);
  const marked = stash.map(({ mentions, ...message }) =>
    mentions ? { ...message, mentions: mentions.map(mark) } : message,
  );
  return isDeepStrictEqual(marked, stash) ? stash : write(workspace, application, marked);
}

/** Puts `draft` aside and answers with the stash, which holds it once this is over. */
export async function putAside(
  workspace: string,
  application: number,
  draft: StashedDraft,
): Promise<Stash> {
  const stash = await readStash(workspace, application);
  if (stash.length >= STASH_MOST) throw new Error("The stash is full");
  const added = { id: randomUUID(), at: new Date().toISOString(), ...draft };
  return write(workspace, application, [added, ...stash]);
}

/** Takes the message `id` out, if it is still there, and answers with the others. */
export async function dropStashed(
  workspace: string,
  application: number,
  id: string,
): Promise<Stash> {
  const stash = await readStash(workspace, application);
  return write(
    workspace,
    application,
    stash.filter((message) => message.id !== id),
  );
}
