// What the tests of follow-up reminders share: applications the person sent, in the app's workspace.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { addApplication, type NewApplication } from "@applycalm/core/applications";
import { setFollowUp } from "@applycalm/core/follow-ups";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { dayAfter } from "../../src/shared/follow-ups.ts";

const workspaceOf = (userData: string) => join(userData, "workspace");

/** The day `days` days from now, before today when negative. */
export const inDays = (days: number): string => dayAfter(new Date(), days);

// Made-up data only (AGENTS.md, rule 8).
export const SENT: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Remote",
  sourceUrl: "http://127.0.0.1:1/kestrel-maps/frontend",
  status: "applied",
};
export const PLANNER: NewApplication = {
  ...SENT,
  company: "Orchard Lane",
  roleTitle: "Garden Planner",
  sourceUrl: "http://127.0.0.1:1/orchard-lane/planner",
};
export const ANALYST: NewApplication = {
  ...PLANNER,
  roleTitle: "Billing Analyst",
  sourceUrl: "http://127.0.0.1:1/orchard-lane/analyst",
};

/** Sets the reminder of `application` in the workspace of `userData`, also while the app runs. */
export const remind = (userData: string, application: string, day: string) =>
  Effect.runPromise(
    Effect.provide(setFollowUp(Number(application), day), storageLayer(workspaceOf(userData))),
  );

/** Keeps applications for the app in `userData`, each with its reminder's day, and gives their ids. */
export async function keepSent(
  userData: string,
  applications: readonly (readonly [NewApplication, string | undefined])[],
): Promise<string[]> {
  mkdirSync(workspaceOf(userData));
  const adding = Effect.all(applications.map(([application]) => addApplication(application)));
  const ids = await Effect.runPromise(Effect.provide(adding, storageLayer(workspaceOf(userData))));
  for (const [index, [, day]] of applications.entries())
    if (day !== undefined) await remind(userData, String(ids[index]), day);
  return ids.map(String);
}
