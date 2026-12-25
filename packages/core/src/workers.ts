// Who worked on an application, for its record: the agents its runs name and the helpers they asked
// (ARCHITECTURE §3.7).
import { Effect } from "effect";
import { agentOf, helpersOf } from "./helpers.ts";
import type { AgentUsed, RunEndReason, RunEvent } from "./run-events.ts";
import { runsOf } from "./runs.ts";

type Helper = Effect.Success<ReturnType<typeof helpersOf>>[number];

/** An agent as its runs name it, with the helpers those runs asked. */
interface Worker {
  readonly agent: AgentUsed;
  readonly helpers: readonly Helper[];
}

/** The ends of a turn whose AI never ran, unless the run kept something it did. */
const NEVER_RAN: ReadonlySet<string> = new Set<RunEndReason>([
  "codexMissing",
  "codexVersion",
  "signedOut",
  "signInLocked",
  "serverName",
  "homeChanged",
  "folderUnusable",
  "accountFolderChanged",
  "accountRemoved",
  "modelNotListed",
  "picturesUnsupported",
  "excludedCv",
  "tinyfishKey",
  "piEffort",
  "openCodeEffort",
  "cliEffort",
  "piLink",
  "cliMissing",
  "cliSignedOut",
  "cliLink",
]);
/** What the app itself keeps as a turn starts or ends. */
const OF_THE_APP: ReadonlySet<string> = new Set<RunEvent["kind"]>([
  "agentUsed",
  "ownSetup",
  "missingFiles",
  "provider",
  "ended",
]);

/**
 * Whether a run whose feed holds `events` ended before its AI could run. What the person does later
 * is kept on the last run too, so only what stands before that end tells.
 */
export const neverRan = (events: readonly RunEvent[]): boolean => {
  const end = events.findIndex(
    (event) => event.kind === "provider" || (event.kind === "ended" && NEVER_RAN.has(event.reason)),
  );
  return end !== -1 && events.slice(0, end).every(({ kind }) => OF_THE_APP.has(kind));
};

/** Whether the helper's AI could start. For one the person asked, no run says so. */
const couldStart = ({ why }: Helper) => why !== "notReady" && why !== "providerChanged";

/**
 * Each agent that worked on `application`, once and the first first, with the helpers it asked,
 * then each the person asked as a helper themselves. Empty where there was no helper. A run names
 * its agent before it can ask one.
 */
export const workedOn = (application: number) =>
  Effect.gen(function* () {
    const helpers = (yield* helpersOf(application)).filter(
      (helper) => helper.asker === "agent" || couldStart(helper),
    );
    if (helpers.length === 0) return [];
    const agents = new Map<string, Worker>();
    const add = (agent: AgentUsed, asked: readonly Helper[]) => {
      // A renamed account is still the same agent, and goes by its latest name.
      const key = JSON.stringify({ ...agent, accountName: null });
      agents.set(key, { agent, helpers: [...(agents.get(key)?.helpers ?? []), ...asked] });
    };
    for (const run of yield* runsOf(application)) {
      const agent = agentOf(run.events);
      if (agent === null || neverRan(run.events)) continue;
      add(
        agent,
        helpers.filter((helper) => helper.run === run.id && helper.asker === "agent"),
      );
    }
    for (const helper of helpers)
      if (helper.asker === "person" && helper.agent !== null) add(helper.agent, [helper]);
    return [...agents.values()];
  });
