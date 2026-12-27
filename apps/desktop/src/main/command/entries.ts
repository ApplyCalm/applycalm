// What the command line tool reads of the workspace, in the shape its JSON has. A program reads it,
// so a field changes its name or its meaning only with VERSION.
import { ApplicationNotFound, appliedAtOf, listApplications } from "@applycalm/core/applications";
import type { StoredApplication } from "@applycalm/core/applications";
import type { Attention } from "@applycalm/core/attention";
import { waitsUnanswered } from "@applycalm/core/next-step";
import { runsOf } from "@applycalm/core/runs";
import { Effect } from "effect";
import type { Status } from "../../shared/applications.ts";
import { listedOf } from "../applications-view.ts";
import { withAshbyMarked } from "../ashby-form.ts";
import { cvsOfJob } from "../job-cvs.ts";
import { withLookedNames } from "../looked-names.ts";
import { phoneHistory } from "../phone-history.ts";
import { type Stage, stageOf } from "./stage.ts";

/** The version of the JSON's shape. */
export const VERSION = 1;

export interface Entry {
  readonly number: number;
  readonly company: string | null;
  readonly role: string | null;
  readonly status: Status;
  /** What it waits on the person for, or `failed` when its agent did not finish. */
  readonly needs: Pick<Attention, "kind" | "otherSite" | "suggestion"> | null;
  readonly link: string | null;
  readonly changedAt: string;
}

export interface ShownEntry extends Entry {
  readonly location: string | null;
  readonly savedAt: string;
  readonly appliedAt: string | null;
  readonly stage: Stage;
  /** The last steps, the first first, as a phone's history has them. No answer is among them. */
  readonly steps: ReturnType<typeof phoneHistory>;
}

function entryOf(application: StoredApplication, needs: Attention | undefined): Entry {
  const { company, role, status, sourceUrl, changedAt } = listedOf(application);
  const waits = needs && {
    kind: needs.kind,
    ...(needs.otherSite === true ? { otherSite: needs.otherSite } : {}),
    // The agent suggests a new application, which is no permission it needs.
    ...(needs.suggestion === true ? { suggestion: needs.suggestion } : {}),
  };
  const { id: number } = application;
  return { number, company, role, status, needs: waits ?? null, link: sourceUrl, changedAt };
}

/** Every application, the one changed last first, as the Applications page lists them. */
export const listEntries = Effect.gen(function* () {
  const all = yield* listApplications;
  return yield* Effect.forEach(all, (each) =>
    Effect.map(waitsUnanswered(each.id), (needs) => entryOf(each, needs)),
  );
});

export const showEntry = (id: number) =>
  Effect.gen(function* () {
    const all = yield* listApplications;
    const found = all.find((application) => application.id === id);
    if (found === undefined) return yield* new ApplicationNotFound({ id });
    const { stage, needs } = yield* stageOf(id);
    const runs = yield* runsOf(id);
    const seen = runs.map((run) => ({
      ...run,
      events: withAshbyMarked([], withLookedNames(run.events, all)),
    }));
    const shown: ShownEntry = {
      ...entryOf(found, needs),
      location: found.location,
      savedAt: found.createdAt,
      appliedAt: yield* appliedAtOf(id),
      stage,
      steps: phoneHistory({ runs: seen, cvs: yield* cvsOfJob(runs) }),
    };
    return shown;
  });
