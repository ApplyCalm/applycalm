import type { TabOwner } from "@applycalm/browser-engine/owner";
import { pauseQuestions } from "@applycalm/core/questions";
import type { Driven, Runs } from "./job-tools.ts";
import type { AnyScope } from "./job-run.ts";

export interface FillControl {
  readonly owner: "person" | "agent" | "held" | "posted";
  answer?: () => boolean;
}

export interface FillOwner extends TabOwner {
  readonly refused: (reason: "button" | "post") => Promise<void>;
}

/** A press can land after the turn has left the queue. Quit still waits for its write. */
async function pauseFill(runs: Runs, application: number, run: number) {
  const saving = runs.options.workspace(pauseQuestions(application, run));
  runs.quitting.turns.add(saving);
  try {
    await saving;
  } finally {
    runs.quitting.turns.delete(saving);
  }
}

export function fillOwner(runs: Runs, application: number, driven: Driven, run: number): FillOwner {
  // The page can post a form before the harness starts. A Send it or Take control before the tools
  // came up gave the person the tab, and their control stands (Next 335).
  if (!driven.owner.isPersons()) runs.control.set(application, { owner: "agent" });
  const pause = () => pauseFill(runs, application, run);
  driven.pause = pause;
  return {
    ...driven.owner,
    refused: async (reason) => {
      driven.owner.toPerson();
      if (runs.driven.get(application) !== driven || driven.pause !== pause) return;
      // A new window reports the post before its form is held. At the tab limit it never opens.
      if (reason === "post") {
        if (runs.control.get(application)?.owner === "agent")
          runs.control.set(application, { owner: "posted" });
        return;
      }
      runs.control.set(application, { owner: "person" });
      await pause();
    },
  };
}

export function formHeld(runs: Runs, application: number) {
  // An idle tab can post again while an earlier answer is still saving.
  if (runs.control.get(application)?.owner !== "person")
    runs.control.set(application, { owner: "held" });
}

// A turn asked for before the person's Send it saw the control as it was, so it counts no more, and
// a fill still to take the tab starts none (Next 335). One asked for after the press starts.
export function sentWithNoWatch(runs: Runs, application: number) {
  runs.control.set(application, { owner: runs.control.get(application)?.owner ?? "held" });
}

// A fresh answer can release a held form. An answer already queued when the form arrived cannot.
export function answeredAtWork(runs: Runs, application: number, current: () => boolean) {
  const control = runs.control.get(application);
  if (control?.owner === "held") control.answer = current;
}

export function freeFor(runs: Runs, scope: AnyScope, handBack?: Driven) {
  const { application } = scope;
  if (runs.working.has(application)) return false;
  const watch = runs.driven.get(application);
  if (watch?.run === "waiting" && watch !== handBack) return false;
  const owner = runs.control.get(application)?.owner;
  if (watch?.run === "continuing" && owner !== "held") return false;
  return !!handBack || !("fillSite" in scope) || (owner !== "person" && owner !== "posted");
}
