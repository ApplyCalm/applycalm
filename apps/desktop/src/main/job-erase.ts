// The step of a delete that takes an application's rows and its files.
import { deleteApplication } from "@applycalm/core/delete";
import { removeWithFiles } from "./cv-own-file.ts";
import type { FileWriters } from "./file-writers.ts";
import type { HeldLines } from "./held-lines.ts";
import { jobFileSteps } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

interface EraseServices {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  readonly writers: Pick<FileWriters, "erase">;
  readonly held: Pick<HeldLines, "betweenNotes">;
  readonly failed: (error: unknown) => void;
}

/**
 * Deletes application `id` once nothing writes for it any more, with its files moved to `aside`, in
 * one step for an export. It waits for that before it holds the notes of the forms.
 * Answers with the applications whose pages named it.
 */
export async function eraseJob(
  { workspace, folder, writers, held, failed }: EraseServices,
  id: number,
  aside: string,
): Promise<readonly number[]> {
  // A CV the person removed before goes with the last application that used it.
  const deleting = () => workspace(deleteApplication(folder, id, aside));
  let naming: readonly number[] = [];
  const erase = () =>
    held.betweenNotes(async () => {
      naming = await removeWithFiles({ workspace, folder }, deleting, failed);
    });
  await writers.erase(id, () => jobFileSteps.inTurn(erase));
  return naming;
}
