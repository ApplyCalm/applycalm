/** What a turn reaches past its own tools: the tab, or helpers that read the profile. */
type Reach = "tab" | "helpers";

/** A turn asked for the browser and for helpers, which would carry the profile onto its pages. */
export class BrowserWithHelpers extends Error {
  constructor() {
    super("A turn takes the browser or helpers, never both.");
  }
}

/** The makers of what a turn reaches: the tab's tools, its driving and its page, or helpers. */
export interface Reaches<Browser, Drive, Helpers, Page> {
  readonly browser: () => Browser;
  readonly drive: () => Drive;
  readonly helpers: () => Helpers;
  readonly page: () => Page;
}

/**
 * Gives a turn the tab, by its tools, its driving or its page, or helpers from their makers, and
 * refuses the other kind once it has one: a turn that reaches the tab starts no helper
 * (ARCHITECTURE §3.6). Helpers are made once.
 */
export function oneReach<Browser, Drive, Helpers, Page>(
  makers: Reaches<Browser, Drive, Helpers, Page>,
): Reaches<Browser, Drive, Helpers, Page> {
  let taken: Reach | undefined;
  const take = (reach: Reach) => {
    if (taken !== undefined && taken !== reach) throw new BrowserWithHelpers();
    taken = reach;
  };
  const onTab =
    <Made>(make: () => Made) =>
    (): Made => {
      take("tab");
      return make();
    };
  let made: { readonly helpers: Helpers } | undefined;
  return {
    browser: onTab(makers.browser),
    drive: onTab(makers.drive),
    page: onTab(makers.page),
    helpers: () => {
      take("helpers");
      made ??= { helpers: makers.helpers() };
      return made.helpers;
    },
  };
}
