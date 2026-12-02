import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { ProfileSaves } from "./ProfilePages.tsx";

type Bridge = Pick<ApplyCalmBridge, "saveContact" | "addJob" | "saveEntry">;

/**
 * The three forms' saves. After each one the page goes back to My profile, which reads the profile
 * again, unless the person left the form's screen while it saved.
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
    job: async (input) => {
      await bridge.addJob(input);
      back();
    },
    entry: async (input) => {
      await bridge.saveEntry(input);
      back();
    },
  };
}
