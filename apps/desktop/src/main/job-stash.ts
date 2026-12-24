// The messages the person puts aside in an application and takes back, kept in its own folder.
import { applicationFolder } from "@applycalm/core/applications";
import { dropStashed, putAside, readStash } from "@applycalm/core/message-stash";
import type { StashedDraft } from "@applycalm/core/stashed-message";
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

export function jobStash({ workspace, folder, writers }: StashServices) {
  // Two changes at once would each write the list without the other's.
  const { inTurn } = oneAtATime();
  const change = async <T>(id: number, write: () => Promise<T>): Promise<T> => {
    await workspace(applicationFolder(id));
    const stash = await writers.write(id, () => inTurn(write));
    if (stash === undefined) throw new Error("The application is being deleted");
    return stash;
  };
  return {
    read: (application: string) => readStash(folder, Number(application)),
    put: ({ application, text, fields }: PutAside) => {
      const id = Number(application);
      const draft: StashedDraft = { text, fields };
      return change(id, () => putAside(folder, id, draft));
    },
    drop: ({ application, id: message }: DropStashed) => {
      const id = Number(application);
      return change(id, () => dropStashed(folder, id, message));
    },
  };
}
