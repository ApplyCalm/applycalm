// The two turns of a look for jobs (ARCHITECTURE §6.6). The one that reads the page is told
// nothing of the person but their wishes, and the one that judges the jobs has no browser.
import type { ListedPage } from "@applycalm/browser-engine/listed-page";
import { factsOf } from "@applycalm/core/job-groups";
import type { JudgedJob, lookOf, ReadPage, toJudge } from "@applycalm/core/job-looks";
import { cvsForAgent } from "@applycalm/core/fit";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import { judgeTurn, listTurn } from "@applycalm/harness-bridge/tools/find-jobs-task";
import { startJudgeTools, startListTools } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import type { Settings } from "../shared/settings.ts";
import { type AgentTurnOptions, agentTurn } from "./cv-import-flow.ts";
import { type ToolTurn, toolTurn } from "./cv-import-run.ts";
import type { ListRead } from "./find-page.ts";
import type { Agreed } from "./run-agent.ts";

/** A list as a turn reads it: its words with a number for each link, and where that leads. */
export type ListText = Pick<ListedPage, "text" | "cut" | "address" | "wordsOf">;
interface Page extends Pick<ListRead, "address" | "title"> {
  readonly page: ListText;
}
type Stored = Effect.Success<ReturnType<typeof lookOf>>;
type Jobs = Effect.Success<ReturnType<typeof toJudge>>;

/** How one turn is to run: until `stop` aborts, with the provider the person said yes to. */
export interface TurnHow extends Agreed {
  readonly stop: AbortSignal;
}

const turnOf = <T>(options: AgentTurnOptions, turn: ToolTurn<T>, { stop, ...agreed }: TurnHow) =>
  agentTurn(
    options,
    options.agentOf(undefined),
    (harness) => toolTurn(turn, harness, options.runs, stop),
    agreed,
  );

const languageOf = (settings: () => Settings) => settings().language;

/** Reads `page` for its jobs. */
export function readingTurn(
  options: AgentTurnOptions,
  { address, title, page }: Page,
  { wishes, jobs }: Pick<Stored, "wishes" | "jobs">,
  how: TurnHow,
) {
  const sought = wishes.map(({ text }) => text);
  const { text, cut } = page;
  const words = listTurn({
    page: { site: new URL(address).host, title, text, cut },
    wishes: sought,
    labels: factsOf(jobs).map(({ label }) => label),
    language: languageOf(options.settings),
  });
  const turn: ToolTurn<ReadPage> = {
    folder: "find-",
    words,
    tools: (keep) => startListTools({ page, wishes: sought, keep }),
  };
  return turnOf(options, turn, how);
}

/**
 * What a judging turn is told of the person: their work, without their name, how to reach them or
 * what they keep out of their CVs. Nothing when they saved no work yet.
 */
export const profileToJudge = Effect.gen(function* () {
  const entries = (yield* listEntries).filter(({ useInCvs }) => useInCvs);
  if (entries.length === 0) return undefined;
  const saved = yield* loadProfile;
  const about = saved && {
    headline: saved.headline,
    notice: saved.notice,
    languages: saved.languages,
    location: saved.location,
    workAuthorization: saved.workAuthorization,
    preferences: saved.preferences,
  };
  return {
    ...about,
    entries: entries.map(({ id, type, org, title, startDate, endDate, bullets, skills }) => ({
      id,
      type,
      org,
      title,
      startDate,
      endDate,
      bullets,
      skills,
    })),
  };
});

/** The person's CVs for the judging turn to pick from. A CV's name is theirs and can hold their own. */
export const cvsToJudge = Effect.map(cvsForAgent, (cvs) =>
  cvs.map(({ id, language, title, summary, entryIds }) => ({
    id,
    language,
    title,
    summary,
    entryIds,
  })),
);

/** Compares `jobs` with the person's profile. */
export function judgingTurn(
  options: AgentTurnOptions,
  {
    jobs,
    profile,
    cvs,
    wishes,
  }: Pick<Stored, "wishes"> & {
    readonly jobs: Jobs;
    readonly profile: object;
    readonly cvs: Effect.Success<typeof cvsToJudge>;
  },
  how: TurnHow,
) {
  // An agent may judge the jobs in more than one call, and a turn keeps its last one alone.
  const judged = new Map<number, JudgedJob>();
  const turn: ToolTurn<ReadonlyMap<number, JudgedJob>> = {
    folder: "judge-",
    words: judgeTurn({
      jobs,
      profile,
      cvs,
      wishes: wishes.filter(({ on }) => on).map(({ text }) => text),
      language: languageOf(options.settings),
    }),
    tools: (keep) =>
      startJudgeTools({
        jobs,
        cvs: cvs.map(({ id }) => id),
        keep: (more) => {
          for (const [id, said] of more) judged.set(id, said);
          keep(judged);
        },
      }),
  };
  return turnOf(options, turn, how);
}

/** A look that ended for want of a profile is one to compare, once the person added their work. */
export const sinceProfile = (look: Stored) =>
  Effect.gen(function* () {
    if (look.problem !== "noProfile" || (yield* profileToJudge) === undefined) return look;
    return { ...look, stage: "done", problem: null } as const;
  });
