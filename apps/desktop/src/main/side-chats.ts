// The side chats of the applications (ARCHITECTURE §3.7). Each question is a session of its own that
// reads and changes nothing, beside the turns: neither a turn's end nor its Stop ends it, and its
// own Stop leaves the turn at work.
import { takesPictures } from "@applycalm/core/attachments";
import {
  askInSideChat,
  clearSideChat,
  endSideQuestion,
  endSideQuestions,
  SideChatBusy,
  type SideEnd,
  toldOnSite,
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
  /** Stops the question at work in one side chat, or in all, and waits until its end is kept. */
  readonly stop: (application?: number) => Promise<void>;
  /** Stops the question at work and deletes the side chat. */
  readonly clear: (application: number) => Promise<void>;
  /** Ends each question whose agent would be told what a site just taken back no longer gives. */
  readonly siteTakenBack: () => Promise<void>;
  /** Who hears that a side chat changed. */
  readonly hears: (listener: (application: number) => void) => void;
}

/** A question at work, from before it is kept until its end is. */
interface Live {
  readonly stop: AbortController;
  /** Why it was stopped. */
  by?: "stopped" | "siteTakenBack" | undefined;
  /** Its agent is about to be told what only a confirmed site gives, and has not been yet. */
  untold?: boolean;
  over: Promise<void>;
}

interface Sides {
  readonly options: JobRunOptions;
  /** The question at work of each application, until its end is kept. */
  readonly working: Map<number, Live>;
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
  return { state: "failed", why: "why" in end ? end.why : "noAnswer" };
}

/** Runs question `id` to its end, which is kept. It never fails. */
async function answered(sides: Sides, asked: Asked, live: Live, id: number): Promise<void> {
  const { options, working, changed } = sides;
  const { application, agent, question } = asked;
  const { workspace, folder } = options;
  const task = async () => {
    // Said before the read, so a site taken back meanwhile finds the question.
    live.untold = true;
    const { text, onSite } = await sideTask(
      { workspace, folder, application, question },
      live.stop.signal,
    );
    if (onSite) await workspace(toldOnSite(id));
    else live.untold = false;
    return text;
  };
  const session = {
    options: sessionsFor(options),
    agent,
    prompt: SIDE_PROMPT,
    compactPrompt: SIDE_COMPACT_PROMPT,
    task,
    started: () => {
      live.untold = false;
    },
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
  const id = await workspace(askInSideChat(application, { question, agent: namedAgent(agent) }));
  changed(application);
  live.over = jobUnderWay(quitting, application, answered(sides, asked, live, id));
}

export function sideChats(options: JobRunOptions, quitting: Quitting): SideChats {
  const working = new Map<number, Live>();
  let heard: ((application: number) => void) | undefined;
  const changed = (application: number) => heard?.(application);
  const sides: Sides = { options, working, quitting, changed };
  const stopOne = async (application: number, by: Live["by"]) => {
    const live = working.get(application);
    if (live === undefined) return;
    live.by ??= by;
    live.stop.abort();
    await live.over;
  };
  const ask = async (asked: Asked): Promise<SideAsked> => {
    const { application } = asked;
    if (quitting.now || quitting.deleted.has(application)) return "changed";
    if (working.has(application)) return "busy";
    const kept = Promise.withResolvers<void>();
    // A Stop that comes before the question is kept waits for it, and then for its session.
    const live: Live = { stop: new AbortController(), over: kept.promise.then(() => live.over) };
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
  };
  const stop = async (application?: number) => {
    const all = application === undefined ? [...working.keys()] : [application];
    await Promise.all(all.map((one) => stopOne(one, "stopped")));
    // One whose end could not be saved before has no session any more.
    await options.workspace(endSideQuestions(quitting.now ? "appClosed" : "stopped", application));
    if (application !== undefined) changed(application);
  };
  return {
    ask: (application, question, agent) => ask({ application, question, agent }),
    stop,
    clear: async (application) => {
      await stop(application);
      await options.workspace(clearSideChat(application));
      changed(application);
    },
    siteTakenBack: async () => {
      const ends = [...working].map(async ([application, live]) => {
        if (await options.workspace(takesPictures(application))) return;
        if (live.untold === true) await stopOne(application, "siteTakenBack");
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
