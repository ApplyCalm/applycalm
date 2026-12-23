// Who worked on an application, for its record: the agents its runs name and the helpers they asked
// (ARCHITECTURE §3.7).
import { Effect } from "effect";
import { helpersOf } from "./helpers.ts";
import type { RunEndReason, RunEvent } from "./run-events.ts";
import { runsOf } from "./runs.ts";

type Helper = Effect.Success<ReturnType<typeof helpersOf>>[number];
type AgentUsed = Extract<RunEvent, { readonly kind: "agentUsed" }>;

/** An agent as its runs name it, with the helpers those runs asked. */
interface Worker {
  readonly agent: Omit<AgentUsed, "kind" | "at">;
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
  "modelNotListed",
  "picturesUnsupported",
  "excludedCv",
  "tinyfishKey",
  "piEffort",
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
const neverRan = (events: readonly RunEvent[]): boolean => {
  const end = events.findIndex(
    (event) => event.kind === "provider" || (event.kind === "ended" && NEVER_RAN.has(event.reason)),
  );
  return end !== -1 && events.slice(0, end).every(({ kind }) => OF_THE_APP.has(kind));
};

/**
 * Each agent that worked on `application`, once and the first first, with the helpers it asked.
 * Empty where none asked a helper. A run names its agent before it can ask one.
 */
export const workedOn = (application: number) =>
  Effect.gen(function* () {
    const helpers = yield* helpersOf(application);
    if (helpers.length === 0) return [];
    const agents = new Map<string, Worker>();
    for (const run of yield* runsOf(application)) {
      const used = run.events.find((event): event is AgentUsed => event.kind === "agentUsed");
      if (used === undefined || neverRan(run.events)) continue;
      const { kind: _kind, at: _at, ...agent } = used;
      // A renamed account is still the same agent, and goes by its latest name.
      const key = JSON.stringify({ ...agent, accountName: null });
      const asked = helpers.filter((helper) => helper.run === run.id);
      agents.set(key, { agent, helpers: [...(agents.get(key)?.helpers ?? []), ...asked] });
    }
    return [...agents.values()];
  });
