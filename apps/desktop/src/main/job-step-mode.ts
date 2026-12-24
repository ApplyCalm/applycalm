import { chooseStepMode } from "@applycalm/core/step-modes";
import type { StepModePick } from "../shared/approval-answer.ts";
import type { JobServices } from "./job-ipc.ts";

/** Keeps the mode the person picked for an application. A turn at work reads it at its next step. */
export async function pickStepMode(
  { workspace, changed }: Pick<JobServices, "workspace" | "changed">,
  { application, mode }: StepModePick,
): Promise<void> {
  const id = Number(application);
  await workspace(chooseStepMode(id, mode));
  changed(id);
}
