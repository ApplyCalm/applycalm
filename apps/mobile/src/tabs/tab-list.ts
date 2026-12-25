// The tabs of the phone's own bar, in their order from the start. A new tab is one more name here,
// with its icon, its title and its screens in PhoneTabs.tsx.

export const TABS = ["needsYouTab", "settingsTab"] as const;
export type Tab = (typeof TABS)[number];

/** The tab of `name`, which the phone's own bar reports as text. */
export const tabNamed = (name: string): Tab | undefined => TABS.find((tab) => tab === name);

const MOST = 99;

/** What the mark on a tab says of `count` things, or nothing while there are none. */
export function badgeOf(count: number): string | undefined {
  if (count === 0) return undefined;
  return count > MOST ? `${MOST}+` : String(count);
}
