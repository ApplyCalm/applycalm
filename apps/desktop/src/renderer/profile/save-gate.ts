/** What a save tells when nothing was saved and the form stays, for the person to choose. */
export type Saved = void | "stays";

/** Whether a form's Submit may save, and the save it lets through. */
export interface SaveGate {
  readonly open: () => boolean;
  /** Makes the save only while the gate is open. */
  readonly run: (save: () => Promise<Saved>) => Promise<void>;
}

/**
 * A save that worked keeps the gate shut: the page then leaves the form, and a second Submit
 * pressed before it goes, as by a double click, would add the same job or entry twice.
 */
export function saveGate(): SaveGate {
  let state: "open" | "saving" | "saved" = "open";
  return {
    open: () => state === "open",
    run: async (save) => {
      if (state !== "open") return;
      state = "saving";
      try {
        state = (await save()) === "stays" ? "open" : "saved";
      } catch (error) {
        state = "open";
        throw error;
      }
    },
  };
}
