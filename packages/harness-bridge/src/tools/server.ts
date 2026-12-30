// ApplyCalm's MCP server for the harness: one loopback HTTP address, with a new token for each
// run, as T3 Code serves its own tools to Codex (ARCHITECTURE §3.6).
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Layer } from "effect";
import { McpProtocol, McpServer } from "effect/ai";
import { HttpRouter } from "effect/http";
import { type BrowserRun, browserHandlers, BrowserToolkit } from "./browser.ts";
import { type CvAskRun, cvAskHandlers, CvAskToolkit } from "./cv-ask.ts";
import { emailHandlers, EmailToolkit } from "./email.ts";
import {
  judgeHandlers,
  type JudgeRun,
  JudgeToolkit,
  listHandlers,
  type ListRun,
  ListToolkit,
} from "./find-jobs.ts";
import {
  type FirstHandoffCalls,
  firstHandoffHandlers,
  FirstHandoffToolkit,
  handoffHandlers,
  HandoffToolkit,
} from "./handoff.ts";
import { delegateRegistration, type HelperRunner, noteRegistration } from "./helpers.ts";
import type { Playbook } from "../playbooks.ts";
import { type ImportRun, importHandlers, ImportToolkit } from "./import.ts";
import { jobHandlers, JobToolkit } from "./job.ts";
import { packHandlers, PackToolkit } from "./pack.ts";
import { playbookHandlers, PlaybookToolkit } from "./playbook.ts";
import { problemRegistration } from "./problem.ts";
import { profileHandlers, ProfileToolkit } from "./profile.ts";
import { questionHandlers, QuestionToolkit } from "./questions.ts";
import { resumeHandlers, ResumeToolkit } from "./resume.ts";
import { routeHandlers, RouteToolkit } from "./route.ts";
import { type PlanCalls, scheduleRegistration } from "./schedule.ts";
import { type TailorRun, tailorHandlers, TailorToolkit } from "./tailor.ts";
import { type ThreadCalls, threadHandlers, ThreadToolkit } from "./threads.ts";

type Registrations = Layer.Layer<never, never, McpServer.McpServer>;

export interface ToolServer {
  readonly url: string;
  /** The header a request must carry, which the harness gets in the thread's settings. */
  readonly authorization: string;
  /** Has `heard` told of each call before its answer goes out, such as for the run's record. */
  readonly onCall: (heard: CallHeard) => void;
  /**
   * Closes the server once its tools have opened, and gives the same end however often it is asked.
   * Fails when they could not open, or had not in time.
   */
  readonly stop: () => Promise<void>;
}

/** Hears the name of a tool the agent called, and whether the call did what it asked. */
export type CallHeard = (tool: string, done: boolean) => Promise<void>;

/** The tools of `registrations`, each telling `heard` its name and its end, and nothing it holds. */
function telling(registrations: Registrations, heard: CallHeard): Registrations {
  const told = Effect.map(McpServer.McpServer, (server) => ({
    ...server,
    addTool: (options: Parameters<typeof server.addTool>[0]) => {
      const tell = (done: boolean) => Effect.promise(() => heard(options.tool.name, done));
      const handle: typeof options.handle = (payload) =>
        options.handle(payload).pipe(
          Effect.tap((result) => tell(!("isError" in result && result.isError === true))),
          Effect.tapError(() => tell(false)),
        );
      return server.addTool({ ...options, handle });
    },
  }));
  return registrations.pipe(Layer.provide(Layer.effect(McpServer.McpServer, told)));
}

// node:http to a web Request, so a closed connection aborts the request's handler.
export function toRequest(req: IncomingMessage, body: Buffer, signal: AbortSignal): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers))
    if (typeof value === "string") headers.set(key, value);
  return new Request(`http://127.0.0.1${req.url ?? "/"}`, {
    method: req.method ?? "GET",
    headers,
    ...(body.length > 0 ? { body: new Uint8Array(body) } : {}),
    signal,
  });
}

// Streamed answers go out chunk by chunk as they come.
export async function send(response: Response, res: ServerResponse): Promise<void> {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  const reader = response.body?.getReader();
  for (
    let next = await reader?.read();
    next !== undefined && !next.done;
    next = await reader?.read()
  )
    res.write(next.value);
  res.end();
}

/**
 * How long a stop waits for tools still opening. SQLite waits up to 5 s for a file in use, and the
 * app ends a turn by force 9.5 s after its stop.
 */
const OPENING_MS = 8_000;

/** Ends as `opening` does, or fails once that takes too long. */
async function opened(opening: Promise<void>): Promise<void> {
  const late = Promise.withResolvers<never>();
  const tooLong = new Error(`The tools had not opened ${OPENING_MS / 1000} s after their stop.`);
  const timer = setTimeout(() => late.reject(tooLong), OPENING_MS);
  try {
    await Promise.race([opening, late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

/** What stops `server` and closes its tools, which `ready` tells have opened. */
function stopOf(
  server: Server,
  {
    ready,
    dispose,
  }: { readonly ready: () => Promise<void>; readonly dispose: () => Promise<void> },
): () => Promise<void> {
  const stop = async () => {
    server.closeAllConnections();
    const closed = new Promise<void>((done) => server.close(() => done()));
    // The store opens as the server is made, and would make its file after a stop that did not
    // wait for it.
    const opening = opened(ready());
    await Promise.allSettled([closed, opening]);
    await dispose();
    await opening;
  };
  let stopping: Promise<void> | undefined;
  return () => (stopping ??= stop());
}

/** The free loopback port `server` listens on, once the computer has given it one. */
function listening(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      const address = server.address();
      resolve(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

/**
 * Serves `registrations` on a free loopback port, refusing a request without the new token. Once
 * it has sent each answer, it calls `answered`, so the app can show what a call changed at once.
 */
export async function serveTools(
  registrations: Registrations,
  answered?: () => void,
): Promise<ToolServer> {
  let hears: CallHeard | undefined;
  const { handler, ...tools } = HttpRouter.toWebHandler(
    McpServer.layerHttp({
      name: "applycalm",
      version: "0.0.1",
      path: "/mcp",
      protocols: [McpProtocol.v2025_06_18, McpProtocol.v2025_03_26],
      registrations: telling(registrations, async (tool, done) => hears?.(tool, done)),
    }),
    { disableLogger: true },
  );
  const authorization = `Bearer ${randomBytes(32).toString("base64url")}`;
  // Node closes a quiet connection after 5 s, just as an agent that took that long may send its
  // next call on it. It stays open until the agent closes it or the server stops.
  const server = createServer({ keepAliveTimeout: 0 }, (req, res) => {
    if (req.headers.authorization !== authorization) {
      // Nothing else ends the connection of a stranger, now that no quiet one runs out.
      res.writeHead(401, { connection: "close" }).end();
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const abort = new AbortController();
      res.on("close", () => abort.abort());
      handler(toRequest(req, Buffer.concat(chunks), abort.signal))
        .then((response) => send(response, res))
        .then(() => answered?.())
        .catch((error: unknown) => {
          res.destroy(error instanceof Error ? error : new Error(String(error)));
        });
    });
  });
  const stop = stopOf(server, tools);
  const port = await listening(server).catch(async (error: unknown) => {
    const [stopped] = await Promise.allSettled([stop()]);
    if (stopped.status === "fulfilled") throw error;
    throw new AggregateError([error, stopped.reason], "The tools got no port, nor stopped whole", {
      cause: error,
    });
  });
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    authorization,
    onCall: (heard) => {
      hears = heard;
    },
    stop,
  };
}

/** The tool of one import, which takes the agent's proposal for the files `run` names. */
export function startImportTools(run: ImportRun): Promise<ToolServer> {
  return serveTools(McpServer.toolkit(ImportToolkit).pipe(Layer.provide(importHandlers(run))));
}

/** The one tool of a turn that asks what a new CV is missing. It has no browser and saves nothing. */
export function startCvAskTools(run: CvAskRun): Promise<ToolServer> {
  return serveTools(McpServer.toolkit(CvAskToolkit).pipe(Layer.provide(cvAskHandlers(run))));
}

/** The one tool of a turn that reads a page for its jobs. It has no browser and no profile. */
export function startListTools(run: ListRun): Promise<ToolServer> {
  return serveTools(McpServer.toolkit(ListToolkit).pipe(Layer.provide(listHandlers(run))));
}

/** The one tool of a turn that compares found jobs with the profile. It has no browser. */
export function startJudgeTools(run: JudgeRun): Promise<ToolServer> {
  return serveTools(McpServer.toolkit(JudgeToolkit).pipe(Layer.provide(judgeHandlers(run))));
}

/** The tool of one tailoring, which takes the agent's changes to the CV `run` names. */
export function startTailorTools(run: TailorRun): Promise<ToolServer> {
  return serveTools(McpServer.toolkit(TailorToolkit).pipe(Layer.provide(tailorHandlers(run))));
}

/** What one run's server works on: the workspace in `folder`, and the application and run. */
export interface RunScope {
  readonly folder: string;
  readonly application: number;
  readonly run: number;
}

/** A turn that may look at the person's other applications, once the person switched that on. */
type Looks = {
  readonly threads?: ThreadCalls | undefined;
  /** What `ac_schedule_task` asks the app about. A turn without it has no such tool. */
  readonly plans?: PlanCalls | undefined;
};

/** What a turn without the tab works on. */
type TurnScope = Pick<RunScope, "folder" | "run"> & Looks;

/**
 * `core` with the tools on the person's other applications, when the turn has them. A turn that
 * opens a page the person has not confirmed, a helper and an import never do.
 */
const withThreads = <Out, Needs>(
  core: Layer.Layer<Out, never, Needs>,
  { run, threads }: TurnScope,
) =>
  threads === undefined
    ? core
    : Layer.mergeAll(
        core,
        McpServer.toolkit(ThreadToolkit).pipe(Layer.provide(threadHandlers(run, threads))),
      );

/** `core` with `ac_schedule_task`, when the app gives the turn what it asks about. */
const withPlans = <Out, Needs>(
  core: Layer.Layer<Out, never, Needs>,
  { run, plans }: Pick<TurnScope, "run" | "plans">,
) => (plans === undefined ? core : Layer.mergeAll(core, scheduleRegistration(run, plans)));

/**
 * The first turn's tools that work on the workspace: the job, the route, the site, a note to the
 * person, which calls `notified`, and the handoff, which `handoff` hears of. The turn opens
 * pages the person has not confirmed, so no tool of it reads the profile or a CV or starts a
 * helper, which reads the profile, as the owner chose on 2026-12-08.
 */
export const workspaceTools = (
  { folder, application, run }: RunScope,
  notified: () => void = () => undefined,
  handoff: FirstHandoffCalls = { handedOver: () => undefined, site: () => undefined },
) =>
  Layer.mergeAll(
    McpServer.toolkit(JobToolkit).pipe(Layer.provide(jobHandlers(folder, application, run))),
    McpServer.toolkit(RouteToolkit).pipe(Layer.provide(routeHandlers(run))),
    noteRegistration(run, notified),
    problemRegistration(run),
    McpServer.toolkit(FirstHandoffToolkit).pipe(Layer.provide(firstHandoffHandlers(run, handoff))),
  ).pipe(
    // A workspace file that will not open is a defect, not an answer a tool gives.
    Layer.provide(Layer.orDie(storageLayer(folder))),
  );

/** The run's browser tools, on the tab `run` reads (ARCHITECTURE §4.4). */
export const browserTools = (run: BrowserRun) =>
  McpServer.toolkit(BrowserToolkit).pipe(Layer.provide(browserHandlers(run)));

/**
 * The fit turn's tools, profile and CV only, with no browser, job or route tools (Next 46). It is
 * the first turn of a run that reads the profile, and it writes the job's fit. With `helpers` it
 * may start a helper too: it opens no page, so what a helper reads of the profile reaches none.
 */
export const fitTools = (scope: TurnScope, helpers?: HelperRunner) => {
  const { folder, run } = scope;
  const core = Layer.mergeAll(
    McpServer.toolkit(ProfileToolkit).pipe(Layer.provide(profileHandlers)),
    McpServer.toolkit(ResumeToolkit).pipe(Layer.provide(resumeHandlers(run))),
    problemRegistration(run),
  );
  const merged =
    helpers === undefined ? core : Layer.mergeAll(core, delegateRegistration(run, helpers));
  return withThreads(withPlans(merged, scope), scope).pipe(
    Layer.provide(Layer.orDie(storageLayer(folder))),
  );
};

/** Every tool of one fit turn, on one server, with no browser, job or route tools. */
export function startFitTools(
  scope: TurnScope,
  answered?: () => void,
  helpers?: HelperRunner,
): Promise<ToolServer> {
  return serveTools(fitTools(scope, helpers), answered);
}

/**
 * Every tool of a run's first turn, on one server. Each call works on that application only
 * (ARCHITECTURE §3.6), and `answered` follows each answer, so the page shows a kept job or route
 * while the turn still works. `handedOver` gives the person the tab at once.
 */
export function startRunTools(
  scope: RunScope,
  browser: BrowserRun,
  { answered, ...handoff }: FirstHandoffCalls & { readonly answered: () => void },
): Promise<ToolServer> {
  return serveTools(
    Layer.mergeAll(workspaceTools(scope, answered, handoff), browserTools(browser)),
    answered,
  );
}

/** What a fill turn's tools tell the app at once, while the agent's turn may still be ending. */
export interface FillCalls {
  /** The agent gave the tab to the person. */
  readonly handedOver: () => void;
  /** The agent asked the person a question, which waits on a card. */
  readonly asked: () => void;
}

/**
 * The fill turn's tools that work on the workspace: the profile, the handoff that ends the turn,
 * and the saved answers and question cards (Questions 15). The job, route and CV tools are left
 * out, since their work is done (Questions 14). With them, the playbook of the form's system, from
 * `playbooks`, those the app ships (Questions 26).
 */
export const fillTools = (
  scope: RunScope & Looks,
  calls: FillCalls,
  playbooks: readonly Playbook[],
) => {
  const { folder, run } = scope;
  const core = Layer.mergeAll(
    McpServer.toolkit(ProfileToolkit).pipe(Layer.provide(profileHandlers)),
    McpServer.toolkit(HandoffToolkit).pipe(Layer.provide(handoffHandlers(run, calls.handedOver))),
    McpServer.toolkit(QuestionToolkit).pipe(Layer.provide(questionHandlers(run, calls.asked))),
    McpServer.toolkit(PlaybookToolkit).pipe(Layer.provide(playbookHandlers(playbooks))),
    problemRegistration(run),
  );
  return withThreads(withPlans(core, scope), scope).pipe(
    Layer.provide(Layer.orDie(storageLayer(folder))),
  );
};

/** Every tool of one fill turn, on one server: `fillTools`, and the browser tools on its tab. */
export function startFillTools(
  scope: RunScope & Looks,
  browser: BrowserRun,
  calls: FillCalls,
  playbooks: readonly Playbook[],
): Promise<ToolServer> {
  return serveTools(Layer.mergeAll(fillTools(scope, calls, playbooks), browserTools(browser)));
}

/** The prepared-pack turn's tools: profile and `ac_pack_prepare`, with no browser tools (Journey C1). */
export const packTools = (scope: TurnScope) => {
  const { folder, run } = scope;
  const core = Layer.mergeAll(
    McpServer.toolkit(ProfileToolkit).pipe(Layer.provide(profileHandlers)),
    McpServer.toolkit(PackToolkit).pipe(Layer.provide(packHandlers(folder, run))),
  );
  return withThreads(core, scope).pipe(Layer.provide(Layer.orDie(storageLayer(folder))));
};

/** Every tool of one prepared-pack turn, with no browser access. */
export function startPackTools(scope: TurnScope, answered?: () => void): Promise<ToolServer> {
  return serveTools(packTools(scope), answered);
}

/** The email-draft turn's tools: profile and `ac_email_draft`, with no browser tools (Journey C2). */
export const emailTools = (scope: TurnScope) => {
  const { folder, run } = scope;
  const core = Layer.mergeAll(
    McpServer.toolkit(ProfileToolkit).pipe(Layer.provide(profileHandlers)),
    McpServer.toolkit(EmailToolkit).pipe(Layer.provide(emailHandlers(folder, run))),
  );
  return withThreads(core, scope).pipe(Layer.provide(Layer.orDie(storageLayer(folder))));
};

/** Every tool of one email-draft turn, with no browser access. */
export function startEmailTools(scope: TurnScope, answered?: () => void): Promise<ToolServer> {
  return serveTools(emailTools(scope), answered);
}
