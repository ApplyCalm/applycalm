// When the CVs page reads its CVs beside the person's choices, so that no read takes a choice off the
// page that is not saved yet.

interface Reads {
  /** Lets go of a read on its way. */
  readonly drop: () => void;
  /** Reads the CVs again. */
  readonly read: () => Promise<void>;
  /** Reads what a choice changed, which the page then says when it could not. */
  readonly again: () => Promise<void>;
}

/** Reads wait for the person's choices, and one read follows the last of them. */
export function readsAround({ drop, read, again }: Reads) {
  let choosing = 0;
  let unread = false;
  return {
    /** Reads now, or once no choice is on its way. */
    behind: (): Promise<void> => (choosing === 0 ? read() : Promise.resolve()),
    /** Makes a choice. One that `changes` the CV shows on the page only once it is read. */
    during: async <T>(choice: () => Promise<T>, changes = false): Promise<T> => {
      choosing += 1;
      drop();
      try {
        const answer = await choice();
        unread ||= changes;
        return answer;
      } finally {
        choosing -= 1;
        if (choosing === 0) {
          const asked = unread;
          unread = false;
          await (asked ? again() : read());
        }
      }
    },
  };
}
