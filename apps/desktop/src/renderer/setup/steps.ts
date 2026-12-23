// The addresses of the set-up's steps: "setup" for the first, and "setup/ai" and so on.
import { SETUP_STEPS, type SetupStep } from "../../shared/settings.ts";

export const isSetup = (route: string): boolean => route === "setup" || route.startsWith("setup/");

export const stepIn = (route: string): SetupStep =>
  SETUP_STEPS.find((step) => step === route.split("/")[1]) ?? "welcome";

export const routeOf = (step: SetupStep): string =>
  step === "welcome" ? "setup" : `setup/${step}`;

/** The step after `step`, or undefined after the last. */
export const stepAfter = (step: SetupStep): SetupStep | undefined =>
  SETUP_STEPS[SETUP_STEPS.indexOf(step) + 1];
