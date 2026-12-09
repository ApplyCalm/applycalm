/** What a turn reaches past its own tools: the tab's pages, or helpers that read the profile. */
type Reach = "browser" | "helpers";

/** A turn asked for the browser and for helpers, which would carry the profile onto its pages. */
export class BrowserWithHelpers extends Error {
  constructor() {
    super("A turn takes the browser or helpers, never both.");
  }
}

/**
 * Gives a turn the browser or helpers from their makers, and refuses the other kind once it has
 * one: a turn that opens pages starts no helper (ARCHITECTURE §3.6). Helpers are made once.
 */
export function oneReach<Browser, Helpers>(
  browser: () => Browser,
  helpers: () => Helpers,
): { readonly browser: () => Browser; readonly helpers: () => Helpers } {
  let taken: Reach | undefined;
  const take = (reach: Reach) => {
    if (taken !== undefined && taken !== reach) throw new BrowserWithHelpers();
    taken = reach;
  };
  let made: { readonly helpers: Helpers } | undefined;
  return {
    browser: () => {
      take("browser");
      return browser();
    },
    helpers: () => {
      take("helpers");
      made ??= { helpers: helpers() };
      return made.helpers;
    },
  };
}
