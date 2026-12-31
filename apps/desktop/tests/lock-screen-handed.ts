// What a phone hands its computer for its lock screen, in made-up words.
import type { HandedLockScreen } from "@applycalm/core/phone-link/notices";

export const handedAs = (status: string): HandedLockScreen => ({
  status,
  looks: { space: { s: 8 } },
  texts: {
    fromRight: false,
    newApplication: "New application",
    working: "At work",
    old: "May be out of date",
    needsName: "Needs you: {{name}}",
    worksName: "Works on {{name}}",
    needs: { other: "{{n}} need you" },
    works: { other: "Works on {{n}}" },
    more: { other: "+{{n}}" },
    says: { site: "Confirm the site", fit: "Choose a CV" },
  },
});

/** The status as the server knows it from the phone. */
export const standsAs = (status: string) => ({
  status,
  card: "AtWork",
  token: "cd".repeat(32),
});
