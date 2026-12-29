// The changes that took an application out of its place in the sidebar and can still be undone, by
// the rules of T3 Code's showThreadUndoNotice.ts.

export type UndoKind = "archived" | "settled" | "snoozed" | "unpinned" | "moved";

export interface Undoable {
  readonly application: string;
  readonly kind: UndoKind;
  /** The application's role, which names it when its undo fails. */
  readonly role: string;
  /** Puts back what was there, or answers `false` when that can no longer be put back. */
  readonly undo: () => Promise<unknown>;
}

/** What the notice says: the last kind of change, and how many of it in a row. */
export interface UndoNotice {
  readonly kind: UndoKind;
  readonly count: number;
}

const LASTS_MS = 5000;

/** The changes of the last kind among `offered`, the last first. */
function last(offered: readonly Undoable[]): readonly Undoable[] {
  const kind = offered.at(-1)?.kind;
  const before = offered.findLastIndex((change) => change.kind !== kind);
  return offered.slice(before + 1).toReversed();
}

const same = (one: readonly Undoable[], other: readonly Undoable[]): boolean =>
  one.length === other.length && one.every((change, at) => change === other[at]);

/** `offered` with no change of `application`, as a later change of it stands. */
const without = (offered: readonly Undoable[], application: string) =>
  offered.filter((change) => change.application !== application);

export function undoStore() {
  let offered: readonly Undoable[] = [];
  let shown: UndoNotice | undefined;
  let ends: ReturnType<typeof setTimeout> | undefined;
  let claimed = false;
  let worked = false;
  const listeners = new Set<() => void>();

  const tell = () => {
    for (const heard of listeners) heard();
  };

  function endLater(): void {
    clearTimeout(ends);
    ends = setTimeout(() => {
      worked = false;
      offered = [];
      shown = undefined;
      tell();
    }, LASTS_MS);
  }

  function put(next: readonly Undoable[]): void {
    if (same(next, offered)) return;
    offered = next;
    const group = last(offered);
    const [first] = group;
    shown = first && { kind: first.kind, count: group.length };
    if (first === undefined && !worked) clearTimeout(ends);
    tell();
  }

  return {
    offer: (change: Undoable): void => {
      claimed = true;
      worked = false;
      put([...without(offered, change.application), change]);
      endLater();
    },
    forget: (application: string): void => put(without(offered, application)),
    /** Takes the changes the notice names, so a second press can't undo them twice. */
    take: (): readonly Undoable[] => {
      const group = last(offered);
      put(offered.slice(0, offered.length - group.length));
      return group;
    },
    /** Keeps that an undo worked, which a screen reader hears. */
    worked: (): void => {
      worked = true;
      tell();
      endLater();
    },
    undone: (): boolean => worked,
    notice: (): UndoNotice | undefined => shown,
    /** Whether the undo key is the notice's in a text field too, until the person types there. */
    claims: (): boolean => claimed && shown !== undefined,
    release: (): void => {
      claimed = false;
    },
    watch: (heard: () => void) => {
      listeners.add(heard);
      return () => {
        listeners.delete(heard);
      };
    },
  };
}

/** The window's own, which outlives the page a change was made on. */
export const undos = undoStore();
