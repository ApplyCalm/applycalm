// A change of an application that could not be saved: what its notice says, and the same change
// again for its Try again. It outlives the page the change was made on.

export interface JobFailure {
  /** The application's role, which names it in the notice. */
  readonly role: string;
  /** Makes the same change once more. It ends when the change does, saved or not. */
  readonly again: () => Promise<void>;
  /** How often the person tried again since, so the notice says that it failed again. */
  readonly tries: number;
}

/** Replaces the failure on show by what `change` makes of it. */
export type SetFailure = (change: (now: JobFailure | undefined) => JobFailure | undefined) => void;

/** Waits for a change of the application named `role`, and keeps it for the notice when it fails. */
export type SaveJob = (role: string, change: () => Promise<unknown>) => Promise<void>;

export function savesTo(set: SetFailure): SaveJob {
  const save = async (role: string, change: () => Promise<unknown>, tries: number) => {
    try {
      await change();
    } catch (error) {
      // The notice says so. The cause goes to the developer console.
      console.error(error);
      set(() => ({ role, tries, again: () => save(role, change, tries + 1) }));
      return;
    }
    set((now) => (now?.role === role ? undefined : now));
  };
  return (role, change) => save(role, change, 0);
}
