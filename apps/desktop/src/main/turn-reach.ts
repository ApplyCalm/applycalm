/** What a turn reaches past its own tools: the tab's pages, or helpers that read the profile. */
export type Reach = "browser" | "helpers";

/** A turn asked for the browser and for helpers, which would carry the profile onto its pages. */
export class BrowserWithHelpers extends Error {
  constructor() {
    super("A turn takes the browser or helpers, never both.");
  }
}

/**
 * Takes each reach a turn asks for, and refuses the other kind once one is taken: a turn that
 * opens pages starts no helper (ARCHITECTURE §3.6).
 */
export function oneReach(): (reach: Reach) => void {
  let taken: Reach | undefined;
  return (reach) => {
    if (taken !== undefined && taken !== reach) throw new BrowserWithHelpers();
    taken = reach;
  };
}
