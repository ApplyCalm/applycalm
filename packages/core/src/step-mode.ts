// How the agent works in an application's page (T3_FEATURES §4): `ask` waits for the person's yes
// before each step that changes the page, and `fill` asks only what it can't answer. Neither lets
// the agent submit.
import { Schema } from "effect";

export const STEP_MODES = ["ask", "fill"] as const;
export const StepMode = Schema.Literals(STEP_MODES);
export type StepMode = typeof StepMode.Type;
