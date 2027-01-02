// The tabs of the phone's own bar, in their order from the start. A new tab is one more name here,
// with its icon, its title and its screens in PhoneTabs.tsx.

import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { waitsForPerson } from "../screens/cvs/import-row.ts";

export const TABS = ["needsYouTab", "applicationsTab", "cvsTab", "settingsTab"] as const;
export type Tab = (typeof TABS)[number];

/** The tab of `name`, which the phone's own bar reports as text. */
export const tabNamed = (name: string): Tab | undefined => TABS.find((tab) => tab === name);

interface Waits {
  readonly waiting?: readonly unknown[] | undefined;
  readonly cvImport?: NeedsYou["cvImport"];
}

/** How many things Needs you has for the person: applications, and the new CV of a phone. */
export const countWaiting = ({ waiting = [], cvImport }: Waits): number =>
  waiting.length + (waitsForPerson(cvImport) ? 1 : 0);

const MOST = 99;

/** What the mark on a tab says of `count` things, or nothing while there are none. */
export function badgeOf(count: number): string | undefined {
  if (count === 0) return undefined;
  return count > MOST ? `${MOST}+` : String(count);
}

/** A mark that no one sees. */
const LEFT_TO_RIGHT = String.fromCodePoint(0x200e);

/** A count that Android takes for a text. It would call a number so many new notifications. */
export const asText = (badge: string): string => LEFT_TO_RIGHT + badge;
