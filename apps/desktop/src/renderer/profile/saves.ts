import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { ProfileChange } from "@applycalm/core/phone-link/profile";
import type { ProfileSaves } from "./ProfilePages.tsx";
import type { Saved } from "./save-gate.ts";

type Bridge = Pick<
  ApplyCalmBridge,
  | "saveContact"
  | "savePreferences"
  | "saveJob"
  | "saveEntry"
  | "saveJobWork"
  | "saveStudy"
  | "saveCertification"
  | "removeFromProfile"
>;

/**
 * Whether the form at `route` is still on the screen. `shown` marks while its screen shows, so a
 * save that ends after the person left and reopened the same form moves nothing.
 */
export function formShowing(route: string, address: () => string) {
  let showing = false;
  return {
    open: () => showing && address() === `#${route}`,
    shown: () => {
      showing = true;
      return () => {
        showing = false;
      };
    },
  };
}

interface After {
  /** Whether the form is still on the screen. */
  readonly stillOpen: () => boolean;
  readonly go: (address: string) => void;
  /** Nothing was saved, as what the form was opened on is another one by now or gone. */
  readonly refused: () => Promise<void>;
}

/**
 * The forms' saves and the removal. After each one the page goes back to My profile, which reads
 * the profile again, unless the person left the form's screen while it saved. One that changed nothing
 * leaves the form as it is.
 */
export function profileSaves(bridge: Bridge, { stillOpen, go, refused }: After): ProfileSaves {
  const ends = async (saving: Promise<ProfileChange>): Promise<Saved> => {
    if (typeof (await saving) === "string") {
      await refused();
      return "stays";
    }
    if (stillOpen()) go("#profile");
    return undefined;
  };
  return {
    contact: (input) => ends(bridge.saveContact(input)),
    preferences: (input) => ends(bridge.savePreferences(input)),
    job: (input) => ends(bridge.saveJob(input)),
    entry: (input) => ends(bridge.saveEntry(input)),
    work: (input) => ends(bridge.saveJobWork(input)),
    study: (input) => ends(bridge.saveStudy(input)),
    certification: (input) => ends(bridge.saveCertification(input)),
    remove: async (input) => {
      await ends(bridge.removeFromProfile(input));
    },
  };
}
