// Which screens the app has now.
import type { LinkView } from "@applycalm/core/phone-side/phone-link";

type Group = "alone" | "paired" | "unreadable";

/**
 * The group of screens for `view`. Settings is in every group. It is named by the group too, or it
 * would stay as the only screen when the group changes, with nowhere to go back to.
 */
export function groupOf({ state }: LinkView): Group {
  return state === "paired" || state === "unreadable" ? state : "alone";
}
