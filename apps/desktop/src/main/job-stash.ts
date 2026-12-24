// The messages the person puts aside in an application and takes back, kept in its own folder.
import { applicationFolder, listApplications } from "@applycalm/core/applications";
import { marker } from "@applycalm/core/mention-marks";
import { dropStashed, markStash, putAside, readStash } from "@applycalm/core/message-stash";
import type { DropStashed, PutAside } from "../shared/message-stash.ts";
import type { FileWriters } from "./file-writers.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

export interface StashServices {
  readonly workspace: Workspace;
  /** The workspace's folder, which holds each application's folder. */
  readonly folder: string;
  readonly writers: FileWriters;
}

// Two changes at once would each write the list without the other's, and a delete changes them too.
const { inTurn } = oneAtATime();

export function jobStash({ workspace, folder, writers }: StashServices) {
  const change = async <T>(id: number, write: () => Promise<T>): Promise<T> => {
    await workspace(applicationFolder(id));
    const stash = await writers.write(id, () => inTurn(write));
    if (stash === undefined) throw new Error("The application is being deleted");
    return stash;
  };
  return {
    read: (application: string) => readStash(folder, Number(application)),
    put: ({ application, ...draft }: PutAside) => {
      const id = Number(application);
      return change(id, async () => {
        await putAside(folder, id, draft);
        // What it mentions may have been deleted while it stood in the box.
        return markStash(folder, id, await workspace(marker));
      });
    },
    drop: ({ application, id: message }: DropStashed) => {
      const id = Number(application);
      return change(id, () => dropStashed(folder, id, message));
    },
  };
}

/** Takes the name of what the person deleted out of the messages put aside in every application. */
export async function markDrafts({ workspace, folder, writers }: StashServices): Promise<void> {
  const marking = (await workspace(listApplications)).map(({ id }) =>
    writers.write(id, () => inTurn(async () => markStash(folder, id, await workspace(marker)))),
  );
  // One file that cannot be read keeps no other from its marks.
  const failures = (await Promise.allSettled(marking)).flatMap((marked) =>
    marked.status === "rejected"
      ? [new Error("A stash kept a name", { cause: marked.reason })]
      : [],
  );
  if (failures.length > 0) throw new AggregateError(failures, "Not every stash was marked");
}
