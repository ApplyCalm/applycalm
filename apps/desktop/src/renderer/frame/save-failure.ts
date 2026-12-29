// The changes of applications that could not be saved: what the notice says of each, and the same
// change again for its Try again. They outlive the page a change was made on.
import type { TFunction } from "i18next";
import { isolated } from "../format.ts";

export type Change =
  | "pinned"
  | "unpinned"
  | "snoozed"
  | "unsnoozed"
  | "settled"
  | "unsettled"
  | "followUp"
  | "followUpOff"
  | "moved"
  | "renamed"
  | "archived"
  | "deleted"
  | "copied"
  | "undone";

/** An application a change is about, by the words that name it. */
export interface About {
  readonly id: string;
  readonly role: string;
  readonly company?: string;
}

export interface JobFailure {
  /** The application and what of it the change was about, which the next such change settles. */
  readonly key: string;
  readonly about: About;
  readonly what: Change;
  /** Makes the same change once more. It ends when the change does, saved or not. */
  readonly again: () => Promise<void>;
  /** How often it failed since, so the notice says that it failed again. */
  readonly tries: number;
  readonly trying: boolean;
  /** What had the focus as the change was made. */
  readonly from: Element | null;
}

/** Changes the failures the frame holds, the one to show at the end. */
export type SetFailures = (change: (now: readonly JobFailure[]) => readonly JobFailure[]) => void;

/**
 * Makes a change of an application, and keeps it for the notice when it can't be saved. A change
 * that answers `false` found nothing left to do, and says nothing.
 */
export type SaveJob = (about: About, what: Change, change: () => Promise<unknown>) => Promise<void>;

/** The change that puts back what another one did, as one of the two is what the person wants. */
const OPPOSITE: Partial<Record<Change, Change>> = {
  unpinned: "pinned",
  unsnoozed: "snoozed",
  unsettled: "settled",
  followUpOff: "followUp",
};

interface Frame {
  /** What has the focus now. */
  readonly focused: () => Element | null;
  /** Says that a change was saved after all. */
  readonly saved: () => void;
}

/** `next` in the place it had among `now`, as the person may have the focus on it. */
const inPlace = (now: readonly JobFailure[], next: JobFailure) =>
  now.map((one) => (one.key === next.key ? next : one));

export function savesTo(set: SetFailures, { focused, saved }: Frame): SaveJob {
  return async (about, what, change) => {
    const key = `${about.id} ${OPPOSITE[what] ?? what}`;
    const from = focused();
    const others = (now: readonly JobFailure[]) => now.filter((one) => one.key !== key);
    // An undo that failed before would now put back a state older than this change, and nothing of
    // an application that is gone can be tried again.
    const settled = (now: readonly JobFailure[]) =>
      others(now).filter(
        (one) => one.about.id !== about.id || (what !== "deleted" && one.what !== "undone"),
      );
    /** Whether the change was saved, now that it was made. */
    const tried = async (failed: (now: readonly JobFailure[], one: JobFailure) => JobFailure[]) => {
      let answer: unknown;
      try {
        answer = await change();
      } catch (error) {
        // The notice says so. The cause goes to the developer console.
        console.error(error);
        set((now) => {
          const tries = (now.find((one) => one.key === key)?.tries ?? -1) + 1;
          return failed(now, { key, about, what, again, tries, trying: false, from });
        });
        return false;
      }
      set(answer === false ? others : settled);
      return answer !== false;
    };
    const again = async () => {
      set((now) => now.map((one) => (one.key === key ? { ...one, trying: true } : one)));
      if (await tried(inPlace)) saved();
    };
    await tried((now, one) => [...others(now), one]);
  };
}

/** The question a change asks first, which its Try again asks too. */
export const asksAgain = (what: Change): "archive" | "delete" | undefined =>
  what === "archived" ? "archive" : what === "deleted" ? "delete" : undefined;

/** Which change of which application was not saved. */
export function failureWords(t: TFunction, { about, what }: JobFailure): string {
  const role = isolated(about.role);
  const words: Record<Change, () => string> = {
    pinned: () => t("notSaved.pinned", { role }),
    unpinned: () => t("notSaved.unpinned", { role }),
    snoozed: () => t("notSaved.snoozed", { role }),
    unsnoozed: () => t("notSaved.unsnoozed", { role }),
    settled: () => t("notSaved.settled", { role }),
    unsettled: () => t("notSaved.unsettled", { role }),
    followUp: () => t("notSaved.followUp", { role }),
    followUpOff: () => t("notSaved.followUpOff", { role }),
    moved: () => t("notSaved.moved", { role }),
    renamed: () => t("notSaved.renamed", { role }),
    archived: () => t("notSaved.archived", { role }),
    deleted: () => t("notSaved.deleted", { role }),
    copied: () => t("notSaved.copied", { role }),
    undone: () => t("notSaved.undone", { role }),
  };
  return words[what]();
}
