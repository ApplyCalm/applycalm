import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { ProfileSaves } from "./ProfilePages.tsx";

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

/**
 * The forms' saves and the removal. After each one the page goes back to My profile, which reads
 * the profile again, unless the person left the form's screen while it saved.
 */
export function profileSaves(
  bridge: Bridge,
  stillOpen: () => boolean,
  go: (address: string) => void,
): ProfileSaves {
  const back = () => {
    if (stillOpen()) go("#profile");
  };
  return {
    contact: async (input) => {
      await bridge.saveContact(input);
      back();
    },
    preferences: async (input) => {
      await bridge.savePreferences(input);
      back();
    },
    job: async (input) => {
      await bridge.saveJob(input);
      back();
    },
    entry: async (input) => {
      await bridge.saveEntry(input);
      back();
    },
    work: async (input) => {
      await bridge.saveJobWork(input);
      back();
    },
    study: async (input) => {
      await bridge.saveStudy(input);
      back();
    },
    certification: async (input) => {
      await bridge.saveCertification(input);
      back();
    },
    remove: async (id) => {
      await bridge.removeFromProfile(id);
      back();
    },
  };
}
