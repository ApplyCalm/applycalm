// The changes of an application's place in the sidebar, from its row and from its record. One that
// takes it out of its place offers its undo once saved, as T3 Code's thread actions do.
import type { PageAddress } from "./page-address.ts";
import { type UndoKind, undos } from "./undo.ts";

/** An application a change is about, by the words that name it. */
export interface Changed {
  readonly id: string;
  readonly role: string;
}

const offer = ({ id, role }: Changed, kind: UndoKind, undo: () => Promise<unknown>) =>
  undos.offer({ application: id, role, kind, undo });

export async function pin(job: Changed, pinned: boolean): Promise<void> {
  const { setPinned } = window.applycalm;
  await setPinned({ application: job.id, pinned });
  if (pinned) undos.forget(job.id);
  else offer(job, "unpinned", () => setPinned({ application: job.id, pinned: true }));
}

export async function settle(job: Changed, settled: boolean): Promise<void> {
  const { setSettled } = window.applycalm;
  await setSettled({ application: job.id, settled });
  if (settled) offer(job, "settled", () => setSettled({ application: job.id, settled: false }));
  else undos.forget(job.id);
}

/** `before` is the time that stood there. One that is over still counts as activity (settle.ts). */
export async function snooze(job: Changed, until: string | null, before: string | null) {
  const { setSnoozed } = window.applycalm;
  await setSnoozed({ application: job.id, until });
  if (until === null) undos.forget(job.id);
  else offer(job, "snoozed", () => setSnoozed({ application: job.id, until: before }));
}

/** Puts `job` in the job search `to`, or in none, from the one it is in. */
export async function putInto(job: Changed, to: string | null, from: string | null) {
  if (to === from) return;
  const { putInSearch } = window.applycalm;
  await putInSearch({ application: job.id, search: to });
  offer(job, "moved", () => putInSearch({ application: job.id, search: from }));
}

/** Makes a second application for the job of `job`, and opens it unless the person went elsewhere. */
export async function fork(job: Changed, address: PageAddress): Promise<void> {
  const from = address.current();
  const made = await window.applycalm.forkApplication(job.id);
  if (address.current() === from) address.go(`#workspace/${made}`);
}

/**
 * Offers to undo the archiving of `job`, and goes back to its Workspace if that was open. The undo
 * answers `false` once a later change of its status stands.
 */
export function offerArchive(job: Changed, address: PageAddress, wasOpen: boolean): void {
  offer(job, "archived", async () => {
    const undone = await window.applycalm.undoArchive(job.id);
    if (undone && wasOpen && address.current() === `#applications/${job.id}`)
      address.go(`#workspace/${job.id}`);
    return undone;
  });
}
