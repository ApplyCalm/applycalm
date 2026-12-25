// The side chats of the applications (ARCHITECTURE §3.7). Each question is a session of its own that
// reads and changes nothing, beside the turns: neither a turn's end nor its Stop ends it, and its
// own Stop leaves the turn at work.
import { takesPictures } from "@applycalm/core/attachments";
import { wipeDeleted } from "@applycalm/core/delete";
import {
  askInSideChat,
  clearSideChat,
  endSideQuestion,
  SideChatBusy,
  type SideEnd,
  toldOnSite,
  workingSideQuestions,
} from "@applycalm/core/side-chat";
import type { SideAsked } from "../shared/side-chat.ts";
import { type PersonHelpers, personHelpers, sessionsFor } from "./helper-runs.ts";
import type { JobRunOptions } from "./job-run.ts";
import { lockedSession, type SessionEnd } from "./locked-session.ts";
import { namedAgent, type RunAgent } from "./run-agent.ts";
import { SIDE_COMPACT_PROMPT, SIDE_PROMPT, sideTask } from "./side-told.ts";
import { jobUnderWay, type Quitting } from "./turn-ends.ts";

export interface SideChats {
  /** Asks `question` on `agent`, whose provider the page named to the person. */
  readonly ask: (application: number, question: string, agent: RunAgent) => Promise<SideAsked>;
  /** Stops `question` if it is at work, and waits until its end is kept. One asked since goes on. */
  readonly stopOne: (application: number, question: number) => Promise<void>;
  /** Stops the question at work in one side chat, or in all, and waits until its end is kept. */
  readonly stop: (application?: number) => Promise<void>;
  /** Stops the question at work and deletes the side chat, which takes no question meanwhile. */
  readonly clear: (application: number) => Promise<void>;
  /** Ends each question whose agent has, or would get, what a site just taken back gave. */
  readonly siteTakenBack: () => Promise<void>;
  /** Who hears that a side chat changed. */
  readonly hears: (listener: (application: number) => void) => void;
}

/** A question at work, from before it is kept until its end is. */
interface Live {
  readonly stop: AbortController;
  /** Its id, once it is kept. */
  id?: number;
  /** Whether the site was confirmed as it was asked, so its agent would get what that gives. */
  readonly onSite: Promise<boolean>;
  /** Whether the read of what its agent is told finds that, from the last such read on. */
  told?: Promise<boolean>;
  /** Why it was stopped. */
  by?: "stopped" | "siteTakenBack" | undefined;
  over: Promise<void>;
}

interface Sides {
  readonly options: JobRunOptions;
  /** The question at work of each application, until its end is kept. */
  readonly working: Map<number, Live>;
  /** The delete under way of each application's side chat. */
  readonly deleting: Map<number, Promise<void>>;
  readonly quitting: Quitting;
  readonly changed: (application: number) => void;
}

interface Asked {
  readonly application: number;
  readonly question: string;
  readonly agent: RunAgent;
}

function endOf({ quitting }: Sides, live: Live, end: SessionEnd): SideEnd {
  // An answer that was ready as the person pressed Stop is kept.
  if ("answer" in end && end.answer !== "") return { state: "answered", answer: end.answer };
  if (live.by === "siteTakenBack") return { state: "failed", why: "siteTakenBack" };
  if (live.stop.signal.aborted) return { state: quitting.now ? "appClosed" : "stopped" };
  if (!("why" in end)) return { state: "failed", why: "noAnswer" };
  return { state: "failed", why: end.unconfirmed ? "providerUnconfirmed" : end.why };
}

/** Runs question `id` to its end, which is kept. It never fails. */
async function answered(sides: Sides, asked: Asked, live: Live, id: number): Promise<void> {
  const { options, working, changed } = sides;
  const { application, agent, question } = asked;
  const { workspace, folder } = options;
  const task = async () => {
    const telling = (found: Promise<boolean>) => void (live.told = found);
    const { text, onSite } = await sideTask(
      { workspace, folder, application, question, telling },
      live.stop.signal,
    );
    if (onSite) await workspace(toldOnSite(id));
    return text;
  };
  const session = {
    options: sessionsFor(options, application),
    agent,
    prompt: SIDE_PROMPT,
    compactPrompt: SIDE_COMPACT_PROMPT,
    task,
    stopped: live.stop.signal,
    name: "side",
  };
  await lockedSession(session, async (end) => {
    // One that could not be saved leaves the question at work until a Stop or the next start.
    await workspace(endSideQuestion(id, endOf(sides, live, end))).catch(options.cleanupFailed);
    if (working.get(application) === live) working.delete(application);
    changed(application);
  });
}

/** Keeps the question and starts its session, which goes on after the answer here. */
async function asking(sides: Sides, asked: Asked, live: Live): Promise<void> {
  const { options, quitting, changed } = sides;
  const { application, question, agent } = asked;
  const { workspace } = options;
  await live.onSite;
  const id = await workspace(askInSideChat(application, { question, agent: namedAgent(agent) }));
  live.id = id;
  changed(application);
  live.over = jobUnderWay(quitting, application, answered(sides, asked, live, id));
}

/** Stops `live`, and waits until its end is kept and its session is gone. */
async function ended(live: Live, by: Live["by"]): Promise<void> {
  live.by ??= by;
  live.stop.abort();
  await live.over;
}

/** Ends each of `questions` that is still at work: one whose end could not be saved before. */
async function endLeft({ options, quitting }: Sides, questions: readonly number[]): Promise<void> {
  const state = quitting.now ? "appClosed" : "stopped";
  for (const id of questions) await options.workspace(endSideQuestion(id, { state }));
}

async function asks(sides: Sides, asked: Asked): Promise<SideAsked> {
  const { options, working, quitting, deleting } = sides;
  const { application } = asked;
  if (quitting.now || quitting.deleted.has(application)) return "changed";
  if (deleting.has(application)) return "deleting";
  if (working.has(application)) return "busy";
  const kept = Promise.withResolvers<void>();
  const live: Live = {
    stop: new AbortController(),
    onSite: options.workspace(takesPictures(application)),
    // A Stop that comes before the question is kept waits for it, and then for its session.
    over: kept.promise.then(() => live.over),
  };
  working.set(application, live);
  try {
    await asking(sides, asked, live);
    return "asked";
  } catch (error) {
    working.delete(application);
    live.over = Promise.resolve();
    if (error instanceof SideChatBusy) return "busy";
    throw error;
  } finally {
    kept.resolve();
  }
}

/** Stops what is at work in `application` or in all. What is asked meanwhile is none of it. */
async function stopAll(sides: Sides, application?: number): Promise<void> {
  const { options, working } = sides;
  const lives = [...working].filter(([of]) => application === undefined || of === application);
  const [left] = await Promise.all([
    options.workspace(workingSideQuestions(application)),
    ...lives.map(([, live]) => ended(live, "stopped")),
  ]);
  await endLeft(sides, left);
}

async function deleted(sides: Sides, application: number): Promise<void> {
  const { workspace, cleanupFailed } = sides.options;
  try {
    await stopAll(sides, application);
    await workspace(clearSideChat(application));
    // The words are out of the store. What is left of them in its file goes as after a delete.
    await workspace(wipeDeleted).catch(cleanupFailed);
  } finally {
    sides.deleting.delete(application);
  }
  sides.changed(application);
}

export function sideChats(options: JobRunOptions, quitting: Quitting): SideChats {
  const [working, deleting] = [new Map<number, Live>(), new Map<number, Promise<void>>()];
  let heard: ((application: number) => void) | undefined;
  const changed = (application: number) => heard?.(application);
  const sides: Sides = { options, working, deleting, quitting, changed };
  return {
    ask: (application, question, agent) => asks(sides, { application, question, agent }),
    stopOne: async (application, question) => {
      const live = working.get(application);
      if (live?.id === question) await ended(live, "stopped");
      const left = await options.workspace(workingSideQuestions(application));
      await endLeft(
        sides,
        left.filter((id) => id === question),
      );
      changed(application);
    },
    stop: async (application) => {
      await stopAll(sides, application);
      if (application !== undefined) changed(application);
    },
    clear: (application) => {
      const under = deleting.get(application) ?? deleted(sides, application);
      deleting.set(application, under);
      return under;
    },
    siteTakenBack: async () => {
      const ends = [...working].map(async ([application, live]) => {
        if (await options.workspace(takesPictures(application))) return;
        if ((await live.onSite) || (await live.told)) await ended(live, "siteTakenBack");
      });
      await Promise.all(ends);
    },
    hears: (listener) => {
      heard = listener;
    },
  };
}

/** What the person asks beside the turns, which no turn's end stops. */
export interface Asides {
  /** The helpers the person asked. */
  readonly beside: PersonHelpers;
  readonly side: SideChats;
}

export const asides = (options: JobRunOptions, quitting: Quitting): Asides => ({
  beside: personHelpers(options, quitting),
  side: sideChats(options, quitting),
});
