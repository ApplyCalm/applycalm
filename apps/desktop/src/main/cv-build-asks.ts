// The turn that asks what a saved CV is missing (ARCHITECTURE §7, step 1). It is told the CV's work
// without the person's name and how to reach them, has no page and no browser, and saves nothing.
import { listCvs } from "@applycalm/core/cvs";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import type { CvAsk } from "@applycalm/harness-bridge/tools/cv-ask";
import { askTurn } from "@applycalm/harness-bridge/tools/cv-build-task";
import { startCvAskTools } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import { type AgentTurnOptions, agentTurn } from "./cv-import-flow.ts";
import { toolTurn } from "./cv-import-run.ts";
import type { TurnHow } from "./find-turns.ts";
import type { RunAgent } from "./run-agent.ts";

/** CV `id` by its work, with whether its person can be reached, or undefined once it is gone. */
export const cvToAsk = (id: number) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((one) => one.id === id);
    if (cv === undefined) return undefined;
    const entries = (yield* listEntries).filter(
      (entry) => entry.useInCvs && cv.entryIds.includes(entry.id),
    );
    const profile = yield* loadProfile;
    const { language, title, summary } = cv;
    return {
      reachable: Boolean(profile?.email?.trim()) && Boolean(profile?.phone?.trim()),
      told: {
        language,
        title,
        summary,
        entries: entries.map(({ type, org, title: name, startDate, endDate, bullets, skills }) => ({
          type,
          org,
          title: name,
          startDate,
          endDate,
          bullets,
          skills,
        })),
      },
    };
  });

/** Has `agent` look at `cv`, and gives its questions, or how the turn ended with none. */
export function askingTurn(
  options: AgentTurnOptions,
  agent: RunAgent,
  cv: object,
  { stop, ...agreed }: TurnHow,
) {
  const turn = {
    folder: "ask-",
    words: askTurn({ cv, language: options.settings().language }),
    tools: (keep: (questions: readonly CvAsk[]) => void) => startCvAskTools({ keep }),
  };
  const runs = (harness: Parameters<Parameters<typeof agentTurn>[2]>[0]) =>
    toolTurn(turn, harness, options.runs, stop);
  return agentTurn(options, agent, runs, agreed);
}
