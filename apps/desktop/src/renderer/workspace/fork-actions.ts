// What the person does with a fork from its Workspace, and with one its CV came back to.
import type { PageAddress } from "../frame/page-address.ts";

export interface ForkActions {
  /** Takes the CV back to the application this one came from, and opens that one. */
  readonly bringBack: () => Promise<void>;
  readonly chooseAnother: () => Promise<void>;
  /** Gives up the CV brought here, and keeps the one the application had. */
  readonly keepOwn: () => Promise<void>;
}

/** The actions of `application`. One the CV can't go back to any more says so on its card. */
export const forkActions = (application: string, address: PageAddress): ForkActions => ({
  bringBack: async () => {
    const from = address.current();
    const to = await window.applycalm.bringCvBack(application);
    // The person may have gone elsewhere meanwhile.
    if (to !== null && address.current() === from) address.go(`#workspace/${to}`);
  },
  chooseAnother: () => window.applycalm.chooseAnotherCv(application),
  keepOwn: () => window.applycalm.keepOwnCv(application),
});
