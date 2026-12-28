// A CV built with the agent, in the main process (ARCHITECTURE §7, step 1). The pages read and the
// answers go to the CV import, whose run, review and Save are the only way into the profile. This
// keeps the way there: what was read, the questions, and where the person stands.
import { statusOf, AT_WORK } from "@applycalm/core/applications";
import { listCvs } from "@applycalm/core/cvs";
import { Effect } from "effect";
import type {
  BuildAnswer,
  BuildFor,
  BuildState,
  BuildStep,
  PartRead,
  ReadPart,
  StartBuild,
} from "../shared/cv-build.ts";
import type { ImportStatus } from "../shared/import-state.ts";
import type { Agent } from "../shared/job.ts";
import { sameFallback } from "../shared/fallback.ts";
import { askingTurn, cvToAsk } from "./cv-build-asks.ts";
import {
  type BuildDraft,
  type BuildWords,
  givenBy,
  holdsWork,
  newDraft,
  skippedAll,
  stepIn,
  withAnswer,
  withoutPart,
  withPart,
} from "./cv-build-draft.ts";
import {
  type AgentTurnOptions,
  currentQuestion,
  keepYes,
  openRuns,
  type PendingProvider,
} from "./cv-import-flow.ts";
import type { KeptImport } from "./cv-import-kept.ts";
import { providerQuestion } from "./cv-import-run.ts";
import { type OwnPage, readsOwn, whose } from "./cv-own-page.ts";
import type { TurnHow } from "./find-turns.ts";
import { type Agreed, ranBy, type RunAgent, shownAgent } from "./run-agent.ts";
import type { Workspace } from "./workspace.ts";

export interface CvBuildOptions extends AgentTurnOptions {
  readonly workspace: Workspace;
  readonly imports: Pick<KeptImport, "give" | "given" | "find" | "status" | "startOver">;
  readonly page: () => OwnPage | undefined;
  readonly words: BuildWords;
  readonly changed: () => void;
  /** Keeps the draft over a restart, or nothing any more. */
  readonly keep: (draft: BuildDraft | undefined) => void;
  readonly failed: (error: unknown) => void;
}

type Ended = Extract<BuildStep, { kind: "offer" }>;

/** The turn that looks for questions: at work, or how it ended with none. */
type Asking =
  | { readonly kind: "asking"; readonly since: string }
  | ({ readonly kind: "ended"; readonly ask?: PendingProvider } & Pick<Ended, "ended" | "ran">);

export interface CvBuild {
  readonly get: () => Promise<BuildState>;
  readonly start: (start: StartBuild) => boolean;
  readonly read: (read: ReadPart) => Promise<PartRead>;
  readonly drop: (id: string) => void;
  readonly send: (to: Agent) => boolean;
  readonly ask: (to: Agent) => Promise<void>;
  readonly confirm: () => Promise<void>;
  readonly stop: () => void;
  readonly answer: (answer: BuildAnswer) => void;
  readonly back: (at: number) => void;
  readonly finish: () => void;
  readonly end: () => void;
  /** The import saved `cvs`, from what this gave it or from the person's files. */
  readonly saved: (cvs: readonly number[]) => void;
  readonly restore: (draft: BuildDraft) => void;
  readonly status: () => ImportStatus;
  readonly quit: () => Promise<void>;
}

/** The draft, the end of it, and each change to it, of which the page hears. */
function inHand({ changed, keep }: Pick<CvBuildOptions, "changed" | "keep">) {
  let draft: BuildDraft | undefined;
  /** What the CV that is done was for, until the person leaves its end. */
  let done: Pick<BuildDraft, "from" | "cv"> | undefined;
  const set = (next: BuildDraft | undefined) => {
    draft = next;
    if (next !== undefined) done = undefined;
    keep(next);
    changed();
  };
  return {
    now: () => draft,
    done: () => done,
    set,
    /** Applies `change` to the draft there is. */
    change: (change: (draft: BuildDraft) => BuildDraft) => {
      if (draft !== undefined) set(change(draft));
    },
    finish: () => {
      if (draft === undefined) return;
      done = { from: draft.from, cv: draft.cv };
      set(undefined);
    },
    end: () => {
      done = undefined;
      set(undefined);
    },
  };
}

type InHand = ReturnType<typeof inHand>;

/** Has `agent` look at the saved CV, and gives how it ended where it left no question. */
async function look(
  { hand, options }: { readonly hand: InHand; readonly options: CvBuildOptions },
  agent: RunAgent,
  how: TurnHow,
): Promise<Asking | undefined> {
  const { workspace } = options;
  const id = hand.now()?.cv ?? null;
  const cv = id === null ? undefined : await workspace(cvToAsk(id));
  if (cv === undefined) {
    hand.finish();
    return undefined;
  }
  const turned = await askingTurn(options, agent, cv.told, how);
  if (how.stop.aborted || turned.kind === "cancelled") return undefined;
  const ran = ranBy(agent);
  if (turned.kind === "provider") {
    const { ask } = turned;
    return { kind: "ended", ended: providerQuestion(ask.provider), ran, ask };
  }
  if (turned.kind !== "found") return { kind: "ended", ended: turned, ran };
  const gaps = turned.found.map((ask) => ({ about: "gap", ...ask }) as const);
  const asks = [...(cv.reachable ? [] : [{ about: "reach" } as const]), ...gaps];
  if (asks.length === 0) hand.finish();
  else hand.change((draft) => ({ ...draft, asks, at: 0 }));
  return undefined;
}

/** The turns that look for questions, one at a time. */
function asksOf(hand: InHand, options: CvBuildOptions) {
  const { changed, failed } = options;
  const runs = openRuns();
  let asking: Asking | undefined;
  const move = (next: Asking | undefined) => {
    asking = next;
    changed();
  };

  const run = async (agent: RunAgent, agrees: (stop: AbortSignal) => Promise<Agreed>) => {
    const stop = runs.next();
    const mine: Asking = { kind: "asking", since: new Date().toISOString() };
    move(mine);
    try {
      const ended = await runs.track(
        agrees(stop).then((agreed) => look({ hand, options }, agent, { ...agreed, stop })),
      );
      if (asking === mine) move(ended);
    } catch (error) {
      if (asking === mine) move({ kind: "ended", ended: { kind: "failed" }, ran: ranBy(agent) });
      failed(error);
    }
  };

  return {
    now: () => asking,
    forget: () => {
      runs.stop();
      asking = undefined;
    },
    stop: () => {
      runs.stop();
      if (asking?.kind === "asking") move(undefined);
    },
    ask: async (to: Agent) => {
      if (hand.now()?.cv == null || asking?.kind === "asking") return;
      const agent = options.agentOf(undefined);
      const now = shownAgent(agent);
      // The page named another AI, so nothing is sent.
      if (!sameFallback(now, to)) move({ kind: "ended", ended: { kind: "agentChanged", now } });
      else await run(agent, () => Promise.resolve({}));
    },
    confirm: async () => {
      const ask = asking?.kind === "ended" ? asking.ask : undefined;
      const agent = options.agentOf(undefined);
      if (ask === undefined || !currentQuestion(options, ask, agent)) move(undefined);
      else await run(agent, (stop) => keepYes(options, ask, stop));
    },
    quit: runs.quit,
  };
}

type Asks = ReturnType<typeof asksOf>;

/** Where the person stands, with the CV and what it is for as they are now. */
async function stateOf(
  { workspace, imports }: CvBuildOptions,
  hand: InHand,
  asks: Asks,
): Promise<BuildState> {
  const draft = hand.now();
  const of = draft ?? hand.done();
  const asking = asks.now();
  const step = (): BuildStep => {
    if (draft === undefined) return { kind: of === undefined ? "start" : "done" };
    if (imports.given() !== undefined) return { kind: "import" };
    const now = stepIn(draft);
    if (now.kind !== "offer" || asking === undefined) return now;
    if (asking.kind === "asking") return { kind: "asking", since: asking.since };
    const { ended, ran } = asking;
    return { ...now, ...(ended && { ended }), ...(ran && { ran }) };
  };
  const shown = step();
  if (of === undefined) return { step: shown, from: null, cv: null };
  return workspace(
    Effect.gen(function* () {
      const cv = (yield* listCvs).find(({ id }) => id === of.cv);
      return {
        step: shown,
        from: yield* stillFor(of.from),
        cv: cv === undefined ? null : { id: cv.id, name: cv.name, language: cv.language },
      };
    }),
  );
}

/** What the CV is for, or nothing once that application left work. */
const stillFor = (from: BuildFor) =>
  Effect.gen(function* () {
    if (typeof from !== "number") return from;
    const waits = yield* statusOf(from).pipe(
      Effect.map((status) => AT_WORK.includes(status)),
      Effect.catchTag("ApplicationNotFound", () => Effect.succeed(false)),
    );
    return waits ? from : null;
  });

/** Reads the page on show as one more part of the CV's start. */
async function readsPart(
  { page, agentOf }: CvBuildOptions,
  hand: InHand,
  press: ReadPart,
): Promise<PartRead> {
  const before = hand.now();
  if (before === undefined) return { kind: "refused", why: "noPage" };
  // The pages the person said yes to for this CV, by site and person.
  const yes = new Set(before.parts.map(({ address }) => whose(address)));
  const agent = () => agentOf(undefined);
  const read = await readsOwn({ page, agent, agreed: (one) => yes.has(one) }, press);
  if (read.kind !== "read") return read;
  const draft = hand.now();
  // The person started again meanwhile.
  if (draft === undefined || draft.start !== before.start)
    return { kind: "refused", why: "unreadable" };
  const next = withPart(draft, read.page);
  if (next === undefined) return { kind: "refused", why: "full" };
  hand.set(next);
  return { kind: "read" };
}

export function cvBuild(options: CvBuildOptions): CvBuild {
  const { imports, words, failed } = options;
  const hand = inHand(options);
  const asks = asksOf(hand, options);
  return {
    get: () => stateOf(options, hand, asks),
    start: ({ start, from }) => {
      if (imports.status() !== null) return false;
      asks.forget();
      hand.set(newDraft(start, from));
      return true;
    },
    read: (press) => readsPart(options, hand, press),
    drop: (id) => hand.change((draft) => withoutPart(draft, id)),
    send: (to) => {
      const draft = hand.now();
      const given = draft && givenBy(draft, words);
      if (given === undefined || !imports.give(given)) return false;
      options.changed();
      // The import's page shows the run, and each way it can end.
      void imports.find(to).catch(failed);
      return true;
    },
    ask: asks.ask,
    confirm: asks.confirm,
    stop: asks.stop,
    answer: ({ at, answer }) => {
      hand.change((draft) => withAnswer(draft, at, answer));
      // A saved CV with every question skipped is done. With no CV yet, the page says what to do.
      const draft = hand.now();
      if (draft !== undefined && draft.cv !== null && skippedAll(draft)) hand.finish();
    },
    back: (at) => hand.change((draft) => (at < draft.asks.length ? { ...draft, at } : draft)),
    finish: () => {
      asks.forget();
      hand.finish();
    },
    end: () => {
      asks.forget();
      if (imports.given() !== undefined) {
        // Each does nothing where the other belongs.
        imports.startOver("review");
        imports.startOver("files");
      }
      hand.end();
    },
    saved: (cvs) => {
      const draft = hand.now() ?? newDraft("file", null);
      const [cv] = cvs;
      if (draft.cv !== null || cv === undefined) hand.finish();
      else hand.set({ ...draft, cv, parts: [], asks: [], at: 0 });
    },
    restore: hand.set,
    status: () => {
      if (asks.now()?.kind === "asking") return "asking";
      const draft = hand.now();
      return draft !== undefined && holdsWork(draft) ? "build" : null;
    },
    quit: asks.quit,
  };
}
