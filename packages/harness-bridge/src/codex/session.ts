// Opens a thread on Codex under the lockdown by default, or with the person's own setup only when
// they explicitly enabled the Settings Advanced override (ARCHITECTURE §3.3). The owner reads
// every change to this file line by line (rule 28).
import { execFile } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { Data, Effect, PubSub, Schema } from "effect";
import {
  CLIENT_INFO,
  type CodexClient,
  type CodexEvent,
  initialize,
  makeCodexClient,
} from "./client.ts";
import {
  Catalog,
  checkProvider,
  checkServers,
  ConfigAnswer,
  launchArguments,
  type LockedThread,
  lockedCatalog,
  lockedThreadStart,
  ownSetupLaunchArguments,
  ownSetupThreadStart,
  readUserSetup,
  type SearchThread,
  searchThreadStart,
  SkillsAnswer,
} from "./lockdown.ts";
import { ownSetupAnswers } from "./approvals.ts";
import { AccountAnswer, ConfigUnread, type Provider } from "./provider.ts";
import type { AskPerson } from "../asks.ts";
import type { HarnessTurn, SearchTurn, TurnPicture } from "../harness.ts";
import { type Steers, steersOf } from "../steer.ts";
import { startCodex } from "./process.ts";
import { checkPictures, modelTraits, type TurnChoice } from "./traits.ts";
import { isTyped, namesModels, typedSettings } from "./typed.ts";
import { CodexTurnFailed, type LastError, lastError, whyFailed } from "./turn-failure.ts";

/** A thread that only searches, before ApplyCalm has read the person's own Codex setup. */
export interface SearchRequest extends Omit<SearchThread, "setup"> {
  /** The provider and address the person confirmed, when their Codex sends runs elsewhere. */
  readonly confirmedProvider?: Provider;
  /** The whole environment Codex gets, which can name a local provider's address. */
  readonly env?: Readonly<Record<string, string>>;
}

/** A locked thread, before ApplyCalm has read the person's own Codex setup. */
export type ThreadRequest = SearchRequest & Pick<LockedThread, "server">;

const ThreadStarted = Schema.Struct({ thread: Schema.Struct({ id: Schema.String }) });

// The person's own config, as T3 Code reads it, and their sign-in, which together say where the
// runs go. One ApplyCalm cannot read starts no thread.
const readConfig = (client: CodexClient, { cwd, env }: SearchRequest) =>
  Effect.gen(function* () {
    const config = yield* client.request(
      "config/read",
      { cwd, includeLayers: false },
      ConfigAnswer,
    );
    const account = yield* client.request("account/read", {}, AccountAnswer);
    return { config, start: { account, ...(env === undefined ? {} : { env }) } };
  }).pipe(
    Effect.catchTag("SchemaError", (error) =>
      Effect.fail(new ConfigUnread({ message: String(error) })),
    ),
  );

// Makes the handshake and reads the person's setup, which every locked thread switches off.
const readSetup = (client: CodexClient, request: SearchRequest) =>
  Effect.gen(function* () {
    yield* initialize(client, CLIENT_INFO);
    // As T3 Code does: read the person's MCP servers and skills, to switch each off by name.
    const { config, start } = yield* readConfig(client, request);
    const skills = yield* client.request("skills/list", { cwds: [request.cwd] }, SkillsAnswer);
    const setup = yield* readUserSetup(config, skills, start);
    yield* checkProvider(setup, request.confirmedProvider);
    yield* checkServers(setup);
    return setup;
  });

/** Makes the handshake, reads the person's setup, and starts one locked thread. Answers its id. */
export const lockThread = (client: CodexClient, request: ThreadRequest) =>
  Effect.gen(function* () {
    const setup = yield* readSetup(client, request);
    const start = lockedThreadStart({ ...request, setup });
    return (yield* client.request("thread/start", start, ThreadStarted)).thread.id;
  });

/** As `lockThread`, for a locked thread that only searches the web. Answers its id. */
export const searchThread = (client: CodexClient, request: SearchRequest) =>
  Effect.gen(function* () {
    const setup = yield* readSetup(client, request);
    const start = searchThreadStart({ ...request, setup });
    return (yield* client.request("thread/start", start, ThreadStarted)).thread.id;
  });

/** `codex debug models --bundled` did not run, or printed what ApplyCalm cannot read. */
export class CatalogUnread extends Data.TaggedError("CatalogUnread")<{
  readonly message: string;
}> {}

/** A Codex to start for a thread that only searches the web. */
export interface SearchCodex extends SearchRequest {
  /** The Codex program: its path, or its name on the PATH that `env` gives. */
  readonly program: string;
  /** The whole environment Codex gets. */
  readonly env: Readonly<Record<string, string>>;
  /** The models the person typed in Settings, which run though Codex's own list lacks them. */
  readonly customModels?: readonly string[];
}

type CatalogRequest = SearchCodex & Pick<HarnessTurn, "pictures">;

export interface LockedCodex extends CatalogRequest, Pick<LockedThread, "server"> {
  /** Explicit user opt-out from Settings Advanced (ARCHITECTURE §3.3). Off by default. */
  readonly ownSetup?: boolean;
  /** Shows the person what Codex asks, in a run with their own setup. A locked run never asks. */
  readonly asks?: AskPerson;
}

// How long Codex may take to print its catalog, as long as Settings waits for its whole check.
const CATALOG_MS = 15_000;

/**
 * Writes the locked catalog for the model into the run folder. Answers its path and the model's
 * traits. A run that stops, or a Codex that prints nothing in time, stops the catalog command.
 */
export const writeCatalog = (codex: CatalogRequest) =>
  Effect.gen(function* () {
    const printed = yield* Effect.tryPromise({
      try: (signal) =>
        promisify(execFile)(codex.program, ["debug", "models", "--bundled"], {
          cwd: codex.cwd,
          env: codex.env,
          maxBuffer: 64 * 1024 * 1024,
          signal,
        }),
      catch: (error) => new CatalogUnread({ message: String(error) }),
    }).pipe(
      Effect.timeoutOrElse({
        duration: CATALOG_MS,
        orElse: () =>
          Effect.fail(new CatalogUnread({ message: `No catalog in ${String(CATALOG_MS)} ms` })),
      }),
    );
    // Codex's own output, so a newer Codex fails the run as Codex's, never as ApplyCalm's own error.
    const bundled = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Catalog))(
      printed.stdout,
    ).pipe(Effect.mapError((error) => new CatalogUnread({ message: String(error) })));
    const args = codex.args ?? [];
    const typed = typedSettings(args);
    const listed = bundled.models.some((model) => model["slug"] === codex.model);
    // A catalog of the person's own, or their own provider's model, is one Codex knows without this.
    // The probe has asked Codex whether that model takes pictures.
    if (isTyped(typed, "model_catalog_json") || (!listed && namesModels(typed)))
      return { file: undefined, traits: modelTraits(undefined) };
    const file = join(codex.cwd, "applycalm-catalog.json");
    const catalog = yield* lockedCatalog(bundled, codex.model, args, codex.customModels);
    const entry: (typeof bundled.models)[number] | undefined = catalog.models[0];
    if (codex.pictures?.length) yield* checkPictures(entry?.["input_modalities"]);
    yield* Effect.sync(() => writeFileSync(file, JSON.stringify(catalog)));
    return { file, traits: modelTraits(entry) };
  });

/**
 * Starts a thread with the person's own Codex setup (ARCHITECTURE §3.3 override): still checks
 * provider confirmation and refuses a conflicting `applycalm` server name, while leaving user
 * tools, skills, and other MCP servers intact.
 */
export const startOwnSetupThread = (client: CodexClient, request: ThreadRequest) =>
  Effect.gen(function* () {
    yield* initialize(client, CLIENT_INFO);
    const { config, start } = yield* readConfig(client, request);
    const setup = yield* readUserSetup(config, { data: [] }, start);
    yield* checkProvider(setup, request.confirmedProvider);
    yield* checkServers(setup);
    const started = yield* client.request(
      "thread/start",
      ownSetupThreadStart(request),
      ThreadStarted,
    );
    return started.thread.id;
  });

/**
 * Starts Codex with the person's own setup, keeping the isolated run cwd and MCP server. What
 * Codex asks before it acts goes to the person (ARCHITECTURE §3.3 override).
 */
export const startOwnSetupCodex = (codex: LockedCodex) =>
  Effect.gen(function* () {
    const transport = yield* startCodex({
      program: codex.program,
      args: ownSetupLaunchArguments(codex.args),
      cwd: codex.cwd,
      env: codex.env,
    });
    const { answer, heard } = ownSetupAnswers(codex.asks);
    const client = yield* makeCodexClient(transport, answer, heard);
    const threadId = yield* startOwnSetupThread(client, codex);
    return { client, threadId };
  });

// Starts Codex locked down, and the one thread `open` starts on it.
const startLocked = <E>(
  codex: CatalogRequest,
  open: (client: CodexClient) => Effect.Effect<string, E>,
  asks?: AskPerson,
) =>
  Effect.gen(function* () {
    const { file, traits } = yield* writeCatalog(codex);
    const transport = yield* startCodex({
      program: codex.program,
      args: launchArguments(file, codex.args),
      cwd: codex.cwd,
      env: codex.env,
    });
    // Tools the person's arguments switch on ask the person, as in a run with their own setup.
    const { answer, heard } = ownSetupAnswers(codex.args?.length ? asks : undefined);
    const client = yield* makeCodexClient(transport, answer, heard);
    const threadId = yield* open(client);
    return { client, threadId, traits };
  });

/**
 * Starts Codex locked down, with one locked thread. Both stop when the scope closes. Answers the
 * traits of the model's catalog entry too, which bound the effort and speed a turn may name.
 */
export const startLockedCodex = (codex: LockedCodex) =>
  startLocked(codex, (client) => lockThread(client, codex), codex.asks);

/** As `startLockedCodex`, with one locked thread that only searches the web. */
export const startSearchCodex = (codex: SearchCodex) =>
  startLocked(codex, (client) => searchThread(client, codex));

const TurnStarted = Schema.Struct({ turn: Schema.Struct({ id: Schema.String }) });
const TurnCompleted = Schema.Struct({
  turn: Schema.Struct({
    id: Schema.String,
    status: Schema.String,
    error: Schema.optionalKey(Schema.Unknown),
  }),
});
const ItemCompleted = Schema.Struct({ turnId: Schema.String, item: Schema.Unknown });
const isAgentMessage = Schema.is(Schema.Struct({ type: Schema.Literal("agentMessage") }));
const AgentMessage = Schema.Struct({
  text: Schema.String,
  phase: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

/**
 * The words of an item of turn `turnId` that the person reads: an agent's message that answers,
 * as T3 Code shows it, and never its commentary while it works. Answers "" for any other item.
 */
const wordsOf = (params: unknown, turnId: string) =>
  Effect.gen(function* () {
    const { turnId: of, item } = yield* Schema.decodeUnknownEffect(ItemCompleted)(params);
    if (of !== turnId || !isAgentMessage(item)) return "";
    const { text, phase } = yield* Schema.decodeUnknownEffect(AgentMessage)(item);
    const answers = phase === undefined || phase === null || phase === "final_answer";
    return answers ? text.trim() : "";
  });

// A call of Codex's web search that searched. One that opened a page, or looked for words in one,
// got the page's address from the model, so nothing it lists counts as found.
const isWebSearch = Schema.is(
  Schema.Struct({
    type: Schema.Literal("webSearch"),
    action: Schema.Struct({ type: Schema.Literal("search") }),
  }),
);
const WebSearch = Schema.Struct({
  results: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.Unknown))),
});
const hasAddress = Schema.is(Schema.Struct({ url: Schema.String }));

/**
 * The address of each result that a search of turn `turnId` lists. Codex passes the results on as
 * the search service sent them, so a result of a kind with no address is left out.
 */
const addressesOf = (params: unknown, turnId: string) =>
  Effect.gen(function* () {
    const { turnId: of, item } = yield* Schema.decodeUnknownEffect(ItemCompleted)(params);
    if (of !== turnId || !isWebSearch(item)) return [];
    const { results } = yield* Schema.decodeUnknownEffect(WebSearch)(item);
    return (results ?? []).flatMap((result) => (hasAddress(result) ? [result.url] : []));
  });

const TurnSteered = Schema.Struct({ turnId: Schema.String });
const isSentMessage = Schema.is(
  Schema.Struct({ type: Schema.Literal("userMessage"), clientId: Schema.String }),
);

/** Sends the person's words into turn `turnId`, as T3 Code steers Codex, under the id `id`. */
const steerWith = (client: CodexClient, threadId: string, expectedTurnId: string) => {
  const steer = (clientUserMessageId: string, text: string) => {
    const input = [{ type: "text", text }];
    const params = { threadId, clientUserMessageId, expectedTurnId, input };
    return Effect.runPromise(client.request("turn/steer", params, TurnSteered));
  };
  return steer;
};

// Codex can take words and stop before the agent reads them. Only their own item in the thread
// shows that the agent has them, as T3 Code found.
const noteSteered = (params: unknown, steers: Steers) =>
  Effect.gen(function* () {
    const { item } = yield* Schema.decodeUnknownEffect(ItemCompleted)(params);
    if (isSentMessage(item)) steers.read(item.clientId);
  });

/** What a run hears of a turn while it runs. */
type Said = (words: string) => Promise<void>;
type Found = (addresses: readonly string[]) => Promise<void>;

// Tells the run what a completed item of the turn holds for it.
const tell = (params: unknown, turnId: string, said?: Said, found?: Found) =>
  Effect.gen(function* () {
    const words = said === undefined ? "" : yield* wordsOf(params, turnId);
    if (said !== undefined && words !== "") yield* Effect.promise(() => said(words));
    const addresses = found === undefined ? [] : yield* addressesOf(params, turnId);
    if (found !== undefined && addresses.length > 0) yield* Effect.promise(() => found(addresses));
  });

/**
 * The next event Codex sent, or why Codex stopped once every event it sent is read. The client
 * hears each event before it hears Codex stop, so an event already sent is never lost to the stop.
 */
const nextEvent = (client: CodexClient, events: PubSub.Subscription<CodexEvent>) =>
  Effect.gen(function* () {
    const [sent] = yield* PubSub.takeUpTo(events, 1);
    if (sent !== undefined) return sent;
    return yield* Effect.raceFirst(
      PubSub.take(events),
      Effect.flatMap(client.stopped, Effect.fail),
    );
  });

/** A picture as a turn's input takes one, as T3 Code's Codex adapter sends it: a data URL. */
const pictureInput = ({ kind, bytes }: TurnPicture) => ({
  type: "image",
  url: `data:image/${kind};base64,${Buffer.from(bytes).toString("base64")}`,
});

/**
 * The parameters of `turn/start`: the text, then the person's pictures, with the effort and speed
 * when chosen. A picture goes as its bytes, never as a path the agent could read.
 */
export const turnStartParams = (
  threadId: string,
  text: string,
  choice: TurnChoice = {},
  pictures: readonly TurnPicture[] = [],
) => ({
  threadId,
  input: [{ type: "text", text }, ...pictures.map(pictureInput)],
  ...(choice.effort === undefined ? {} : { effort: choice.effort }),
  ...(choice.serviceTier === undefined ? {} : { serviceTier: choice.serviceTier }),
});

/** The parameters of `turn/start` for `turn` on the thread that `started` for it. */
export const turnParamsFor = (
  started: { readonly threadId: string; readonly choice: TurnChoice },
  turn: Pick<HarnessTurn, "task" | "pictures">,
) => turnStartParams(started.threadId, turn.task, started.choice, turn.pictures);

/**
 * Sends one turn on the thread, and answers how the turn ended. `heard.started` hears that the
 * turn starts, once Codex took the task. Each answer the agent gives goes to
 * `heard.said` as it completes, and the addresses each web search lists go to `heard.found`.
 * `heard.takesWords` gets the way to send the person's words into the turn.
 * A turn Codex ends as failed fails with `CodexTurnFailed` when Codex said why, in the words
 * T3 Code shows (`whyFailed`).
 */
export const runTurn = (
  client: CodexClient,
  params: ReturnType<typeof turnStartParams>,
  heard: Partial<Pick<SearchTurn, "said" | "found" | "started">> &
    Pick<HarnessTurn, "takesWords"> = {},
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const events = yield* client.subscribe;
      const started = yield* client.request("turn/start", params, TurnStarted);
      heard.started?.();
      const steer = steerWith(client, params.threadId, started.turn.id);
      const steers = steersOf(heard.takesWords, steer);
      yield* Effect.addFinalizer(() => Effect.sync(steers.end));
      steers.open();
      let last: LastError | undefined;
      const ended = Effect.gen(function* () {
        const event = yield* nextEvent(client, events);
        if (event.method === "item/completed") {
          yield* noteSteered(event.params, steers);
          yield* tell(event.params, started.turn.id, heard.said, heard.found);
          return undefined;
        }
        if (event.method === "error") last = lastError(event.params, started.turn.id) ?? last;
        if (event.method !== "turn/completed") return undefined;
        const { turn } = yield* Schema.decodeUnknownEffect(TurnCompleted)(event.params);
        if (turn.id !== started.turn.id) return undefined;
        const why = turn.status === "failed" ? whyFailed(turn.error, last) : undefined;
        if (why !== undefined) return yield* new CodexTurnFailed({ message: why });
        return turn.status;
      });
      return yield* Effect.repeat(ended, { until: (status) => status !== undefined });
    }),
  );
