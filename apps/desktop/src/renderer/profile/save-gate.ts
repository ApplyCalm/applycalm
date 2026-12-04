/** Whether a form's Submit may save, and the save it lets through. */
export interface SaveGate {
  readonly open: () => boolean;
  readonly run: (save: () => Promise<void>) => Promise<void>;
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
      state = "saving";
      try {
        await save();
        state = "saved";
      } catch (error) {
        state = "open";
        throw error;
      }
    },
  };
}
