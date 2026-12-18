// Files dropped on an application's row in the sidebar wait here until that application's message
// box takes them, as T3 Code's sidebarPendingFileDropStore.ts holds them for its composer: the
// drop opens the application, whose box is not drawn yet.

import { transferred } from "./picture-paste.ts";
import { isDirectory } from "./folder-files.ts";

export interface Dropped {
  readonly files: readonly File[];
  readonly folders: readonly File[];
  readonly directories?: readonly FileSystemDirectoryEntry[];
}

// The drag data store is available only during drop, before the sidebar opens the application.
export function droppedFiles(data: DataTransfer): Dropped {
  const { files, folders } = transferred(data);
  const directories: FileSystemDirectoryEntry[] = [];
  for (const item of data.items) {
    const entry = item.webkitGetAsEntry();
    if (entry && isDirectory(entry)) directories.push(entry);
  }
  return { files, folders, directories };
}

const held = new Map<string, readonly Dropped[]>();
const listeners = new Set<() => void>();

export const hasDropped = (id: string): boolean => held.has(id);

/**
 * Keeps the files dropped on application `id`'s row, tells each open box, and answers whether the
 * drop held any file or folder to keep.
 */
export function holdDropped(id: string, dropped: Dropped): boolean {
  if (!dropped.files.length && !dropped.folders.length && !dropped.directories?.length)
    return false;
  held.set(id, [...(held.get(id) ?? []), dropped]);
  for (const listener of listeners) listener();
  return true;
}

/** Lets go of the files held for every application but `id`, the one the page shows, if any. */
export function forgetDroppedBut(id: string | undefined): void {
  for (const kept of held.keys()) if (kept !== id) held.delete(kept);
}

/** Gives application `id`'s box every file dropped on its row since it last took them. */
export function takeDropped(id: string): Dropped | undefined {
  const drops = held.get(id);
  if (drops === undefined) return undefined;
  held.delete(id);
  return {
    files: drops.flatMap(({ files }) => files),
    folders: drops.flatMap(({ folders }) => folders),
    directories: drops.flatMap(({ directories }) => directories ?? []),
  };
}

/** Calls `listener` on each drop, so a box already open takes the files dropped on its row. */
export function onDropped(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
