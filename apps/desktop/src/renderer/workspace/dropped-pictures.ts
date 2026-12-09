// Files dropped on an application's row in the sidebar wait here until that application's message
// box takes them, as T3 Code's sidebarPendingFileDropStore.ts holds them for its composer: the
// drop opens the application, whose box is not drawn yet.

/** The files of one drop, and the folders in it, which the box refuses as no pictures. */
interface Dropped {
  readonly files: readonly File[];
  readonly folders: readonly File[];
}

const held = new Map<string, readonly Dropped[]>();
const listeners = new Set<() => void>();

/** Keeps the files dropped on application `id`'s row, and tells each open box. */
export function holdDropped(id: string, dropped: Dropped): void {
  held.set(id, [...(held.get(id) ?? []), dropped]);
  for (const listener of listeners) listener();
}

/** Gives application `id`'s box every file dropped on its row since it last took them. */
export function takeDropped(id: string): Dropped | undefined {
  const drops = held.get(id);
  if (drops === undefined) return undefined;
  held.delete(id);
  return {
    files: drops.flatMap(({ files }) => files),
    folders: drops.flatMap(({ folders }) => folders),
  };
}

/** Calls `listener` on each drop, so a box already open takes the files dropped on its row. */
export function onDropped(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
