// The preview's day: Tuesday 1 December 2026, at 11:20 on this machine's clock.
export const NOW = new Date(2026, 11, 1, 11, 20);

export function at(hours: number, minutes: number): Date {
  return new Date(2026, 11, 1, hours, minutes);
}

/** The made-up person who applies. */
export const PERSON = { first: "Maya", initial: "M" } as const;

export const PHONE = "+44 7700 900481";
export const EMAIL = "maya.haddad@example.com";
