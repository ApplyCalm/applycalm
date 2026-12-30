// Claude Code, the person's own install, started for one turn with its own tools switched off.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import {
  besideTyped,
  type GivesWay,
  isAnyTyped,
  names,
  NOTHING_TYPED,
  withoutConnection,
  withVariables,
} from "../typed.ts";
import { claudeAsks, isOurTool } from "./claude-asks.ts";
import { claudeLimits } from "./claude-limits.ts";
import { type CliCommand, type Heard, readTool, runLines } from "./lines.ts";
import {
  cliEnv,
  CliFailure,
  type CliModel,
  type CliPick,
  type CliSetup,
  type CliTurn,
  instructions,
  takesEffort,
  withInstructions,
} from "./provider.ts";
import { claudeUsage } from "./usage.ts";

const fail = (step: string) => new CliFailure({ provider: "claude", step });
const OURS = "mcp__applycalm";
// How ApplyCalm speaks to Claude Code, whatever the person typed.
const SPEAKS = ["-p", "--input-format", "stream-json", "--output-format", "stream-json"];
const CONNECTION = {
  alone: ["-p", "--print", "-v"],
  withValue: ["--input-format", "--output-format"],
};
const NO_PROMPTS = "--dangerously-skip-permissions";

// Each argument of every start, and the person's own that it gives way to. A saved session would
// keep the CV in the chat outside ApplyCalm's folder.
const kept: readonly GivesWay[] = [
  [["--verbose"], "--verbose"],
  [["--no-session-persistence"], "--continue", "-c", "--resume", "-r"],
];
// The same of the lockdown.
const lockdown: readonly GivesWay[] = [
  [["--strict-mcp-config"], "--strict-mcp-config"],
  [["--disable-slash-commands"], "--disable-slash-commands", "--plugin-dir"],
  [["--no-chrome"], "--chrome"],
  [["--permission-mode", "dontAsk"], "--permission-mode", NO_PROMPTS],
  [["--setting-sources", ""], "--setting-sources"],
];
const toolsAlone = (tools: string): GivesWay => [
  ["--tools", tools],
  "--tools",
  "--allowedTools",
  "--allowed-tools",
  "--permission-mode",
  NO_PROMPTS,
];

// The same of a turn with the person's own setup, whose own settings say what Claude Code asks
// about. They can also set variables over the ones a program starts with, so these go by a flag, which
// wins: no telemetry, which could send the turn's words to a server, no memory, and each command in
// the folder its card names.
const FOLDER = { CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR: "1" };
const QUIET = JSON.stringify({
  env: { CLAUDE_CODE_ENABLE_TELEMETRY: "0", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", ...FOLDER },
});
const ownSetup: readonly GivesWay[] = [
  [["--permission-prompt-tool", "stdio"], "--permission-prompt-tool"],
  [["--settings", QUIET], "--settings"],
];

const typedOf = ({ typed = NOTHING_TYPED }: CliSetup) => typed;

/** The arguments of a start: how ApplyCalm speaks, then `ours` beside what the person typed. */
const argsOf = (setup: CliSetup, ours: readonly GivesWay[]) => {
  const { args } = typedOf(setup);
  return [
    ...SPEAKS,
    ...besideTyped(args, [...kept, ...ours]),
    ...withoutConnection(args, CONNECTION),
  ];
};

/** The variables of a start, with `ours` for the lockdown under the person's own. */
const envOf = (setup: CliSetup, ours: Readonly<Record<string, string>> = {}) =>
  withVariables(
    {
      ...cliEnv(setup.env, ["CLAUDE_CONFIG_DIR"]),
      DISABLE_AUTOUPDATER: "1",
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
      ...ours,
    },
    typedOf(setup).variables,
  );

const BASE = ["--system-prompt", "--system-prompt-file"];
const ADDED = ["--append-system-prompt", "--append-system-prompt-file"];

/**
 * The flag that hands over ApplyCalm's prompt: in place of Claude Code's own in a `locked` turn,
 * else beside it or the one the person's arguments put there. When they name both, or add words of
 * their own to Claude Code's, it goes before the task.
 */
const promptFlag = (args: readonly string[], locked: boolean) => {
  if (locked && !names(args, ...BASE)) return "--system-prompt-file";
  return names(args, ...ADDED) ? undefined : "--append-system-prompt-file";
};

// Claude Code reads the words between two steps of the turn, as T3 Code sends them.
const steer = (uuid: string, text: string) => {
  const message = { role: "user", content: [{ type: "text", text }] };
  return JSON.stringify({ type: "user", message, uuid, priority: "next" }) + "\n";
};

/** The turn's task and pictures as Claude Code reads them. */
function inputOf(turn: CliTurn): string {
  const pictures = "found" in turn ? [] : (turn.pictures ?? []);
  const content = [
    { type: "text", text: "ApplyCalm task:\n" + turn.task },
    ...pictures.map(({ kind, bytes }) => ({
      type: "image",
      source: {
        type: "base64",
        media_type: `image/${kind}`,
        data: Buffer.from(bytes).toString("base64"),
      },
    })),
  ];
  return JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
}

async function commandOf(setup: CliSetup, turn: CliTurn, pick: CliPick): Promise<CliCommand> {
  const search = "found" in turn;
  const own = !search && setup.ownSetup === true;
  const file = join(turn.cwd, "mcp.json");
  // The token goes in the environment, never on a command line another program can read.
  const applycalm = search
    ? undefined
    : {
        type: "http",
        url: turn.server.url,
        headers: { Authorization: "${APPLYCALM_MCP_AUTH}" },
        // Beside many tools of the person's, Claude Code would leave these for a search to find.
        ...(own ? { alwaysLoad: true } : {}),
      };
  const servers = { mcpServers: applycalm ? { applycalm } : {} };
  await writeFile(file, JSON.stringify(servers), { flag: "wx", mode: 0o600 });
  const prompt = join(turn.cwd, "prompt.md");
  await writeFile(prompt, instructions(turn), { flag: "wx", mode: 0o600 });
  const tools = search ? "WebSearch" : "";
  const place = promptFlag(typedOf(setup).args, !own);
  return {
    program: setup.program,
    args: argsOf(setup, [
      ...(own ? ownSetup : [...lockdown, toolsAlone(tools)]),
      [["--allowedTools", search ? tools : OURS]],
      [["--mcp-config", file]],
      ...(place === undefined ? [] : [[[place, prompt]] as const]),
      [["--model", pick.model], "--model"],
      ...(pick.effort === undefined ? [] : [[["--effort", pick.effort], "--effort"] as const]),
    ]),
    cwd: turn.cwd,
    env: search
      ? envOf(setup)
      : {
          ...envOf(setup, {
            MCP_TOOL_TIMEOUT: String(turn.server.toolTimeoutSec * 1000),
            ...(own ? FOLDER : {}),
          }),
          APPLYCALM_MCP_AUTH: turn.server.authorization,
        },
    input: inputOf(place === undefined ? withInstructions(turn) : turn),
    ...(search || turn.takesWords === undefined ? {} : { steer }),
    ...(own ? { asks: (write) => claudeAsks({ cwd: turn.cwd, person: turn.asks }, write) } : {}),
  };
}

const Block = Schema.Struct({ type: Schema.String, text: Schema.optionalKey(Schema.String) });
const event = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.String,
      subtype: Schema.optionalKey(Schema.String),
      tools: Schema.optionalKey(Schema.Array(Schema.String)),
      mcp_servers: Schema.optionalKey(
        Schema.Array(Schema.Struct({ name: Schema.String, status: Schema.String })),
      ),
      message: Schema.optionalKey(Schema.Unknown),
      is_error: Schema.optionalKey(Schema.Boolean),
      tool_use_result: Schema.optionalKey(Schema.Unknown),
      error: Schema.optionalKey(Schema.Unknown),
      api_error_status: Schema.optionalKey(Schema.Unknown),
      api_error_params: Schema.optionalKey(Schema.Unknown),
      rate_limit_info: Schema.optionalKey(Schema.Unknown),
      result: Schema.optionalKey(Schema.Unknown),
      terminal_reason: Schema.optionalKey(Schema.NullOr(Schema.String)),
      command_uuid: Schema.optionalKey(Schema.NullOr(Schema.String)),
      state: Schema.optionalKey(Schema.NullOr(Schema.String)),
      apiKeySource: Schema.optionalKey(Schema.Unknown),
      modelUsage: Schema.optionalKey(Schema.Unknown),
      user_message_uuid: Schema.optionalKey(Schema.NullOr(Schema.String)),
      user_message_uuids: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
    }),
  ),
);
const reply = Schema.decodeUnknownSync(Schema.Struct({ content: Schema.Array(Block) }));
const Listed = Schema.Struct({ content: Schema.Array(Schema.Struct({ url: Schema.String })) });
const isSearch = Schema.is(Schema.Struct({ results: Schema.Array(Schema.Unknown) }));
const isListed = Schema.is(Listed);

/** The addresses a web search lists. Its words can hold links too, which name no source. */
const listed = (result: unknown): readonly string[] =>
  isSearch(result)
    ? result.results.filter(isListed).flatMap(({ content }) => content.map(({ url }) => url))
    : [];

interface Reads {
  readonly search: boolean;
  /** The person typed arguments or variables, which can give Claude Code tools of its own. */
  readonly typed: boolean;
  /** The person's own setup is on, so any tool of theirs can stand beside ApplyCalm's. */
  readonly own: boolean;
}

/** True when the turn has the tools it may have, and ApplyCalm's own server answers. */
function isReady(started: ReturnType<typeof event>, { search, typed, own }: Reads): boolean {
  const { tools = [], mcp_servers: servers = [] } = started;
  if (own) return tools.some(isOurTool);
  if (typed)
    return (
      search || servers.some(({ name, status }) => name === "applycalm" && status === "connected")
    );
  if (search) return servers.length === 0 && tools.every((tool) => tool === "WebSearch");
  return (
    tools.length > 0 &&
    tools.every((tool) => tool.startsWith(`${OURS}__`)) &&
    servers.every(({ name, status }) => name === "applycalm" && status === "connected")
  );
}

const DROPPED = ["cancelled", "discarded", "refused"];

/** What a line says of words sent into the turn: Claude Code names each by the id it came under. */
function sentWords(read: ReturnType<typeof event>): readonly Heard[] {
  const { command_uuid: command, user_message_uuid: one, user_message_uuids: many } = read;
  if (read.type === "command_lifecycle") {
    if (!command) return [];
    if (read.state === "started") return [{ kind: "read", ids: [command] }];
    return DROPPED.includes(read.state ?? "") ? [{ kind: "dropped", ids: [command] }] : [];
  }
  const ids = many ?? (one ? [one] : []);
  return ids.length > 0 ? [{ kind: "read", ids }] : [];
}

const CUT = ["aborted_streaming", "aborted_tools"];

/** What each line of Claude Code's output says, for a turn that searches or one that works. */
export const claudeReader = (search: boolean, typed = false, own = false) => {
  const reads = { search, typed, own };
  const limits = claudeLimits();
  const usage = claudeUsage();
  return (line: string): readonly Heard[] => {
    const read = event(line);
    const windows = limits.hear(read);
    const told: readonly Heard[] = windows.length > 0 ? [{ kind: "limits", windows }] : [];
    return [...sentWords(read), ...told, ...usage(read), ...turnLine(read, reads, limits)];
  };
};

function turnLine(
  read: ReturnType<typeof event>,
  reads: Reads,
  limits: ReturnType<typeof claudeLimits>,
): readonly Heard[] {
  if (read.type === "system" && read.subtype === "init")
    return [isReady(read, reads) ? { kind: "started" } : { kind: "failed", step: "lockdown" }];
  if (read.type === "user") {
    const addresses = reads.search ? listed(read.tool_use_result) : [];
    return addresses.length > 0 ? [{ kind: "found", addresses }] : [];
  }
  if (read.type === "result" && CUT.includes(read.terminal_reason ?? "")) return [{ kind: "cut" }];
  if (read.type === "result") {
    const limit = limits.reached(read);
    return limit === undefined && read.subtype === "success" && read.is_error === false
      ? [{ kind: "ended" }]
      : [{ kind: "failed", step: "prompt", limit }];
  }
  if (read.type !== "assistant") return [];
  const words = reply(read.message)
    .content.flatMap(({ type, text }) => (type === "text" && text ? [text] : []))
    .join("");
  if (limits.refuses(read, words) || words.trim() === "") return [];
  return [{ kind: "said", words }];
}

const status = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ loggedIn: Schema.Boolean })),
);

const signedIn = (setup: CliSetup, cwd: string) =>
  readTool("claude", {
    program: setup.program,
    args: ["auth", "status"],
    cwd,
    env: envOf(setup),
  }).pipe(
    Effect.flatMap((lines) =>
      Effect.try({ try: () => status(lines.join("\n")).loggedIn, catch: () => fail("status") }),
    ),
    Effect.flatMap((loggedIn) => (loggedIn ? Effect.void : Effect.fail(fail("sign-in")))),
  );

const catalog = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      response: Schema.Struct({
        response: Schema.Struct({
          models: Schema.Array(
            Schema.Struct({
              value: Schema.String,
              displayName: Schema.String,
              supportsEffort: Schema.optionalKey(Schema.Boolean),
              supportedEffortLevels: Schema.optionalKey(Schema.Array(Schema.String)),
            }),
          ),
        }),
      }),
    }),
  ),
);

/** The models of Claude Code's answer. A version that names no level of any model says nothing. */
function listedModels(answer: string): readonly CliModel[] {
  const { models } = catalog(answer).response.response;
  const tells = models.some((model) => model.supportedEffortLevels !== undefined);
  return models.map(({ value, displayName, supportsEffort, supportedEffortLevels }) => {
    const levels = supportedEffortLevels ?? (tells && !supportsEffort ? [] : undefined);
    return { id: value, name: displayName, ...(levels ? { reasoningEfforts: levels } : {}) };
  });
}

/** The models the person's own Claude Code offers, asked for without sending a message. */
export const claudeModels = (setup: CliSetup, cwd: string) =>
  Effect.gen(function* () {
    yield* signedIn(setup, cwd);
    const request = {
      type: "control_request",
      request_id: "1",
      request: { subtype: "initialize" },
    };
    const lines = yield* readTool("claude", {
      program: setup.program,
      args: argsOf(setup, [...lockdown, toolsAlone(""), [["--mcp-config", '{"mcpServers":{}}']]]),
      cwd,
      env: envOf(setup),
      input: JSON.stringify(request) + "\n",
    });
    const answer = lines.find((line) => line.includes('"control_response"'));
    return yield* Effect.try({
      try: () => listedModels(answer ?? ""),
      catch: () => fail("models"),
    });
  });

export const runClaude = (setup: CliSetup, turn: CliTurn, pick: CliPick) =>
  Effect.gen(function* () {
    const decided = names(typedOf(setup).args, "--model", "--effort");
    if (pick.effort === undefined || decided) yield* signedIn(setup, turn.cwd);
    // Claude Code runs a level the model lacks at another one and says nothing, so it is asked first.
    else if (!takesEffort(yield* claudeModels(setup, turn.cwd), pick))
      return yield* Effect.fail(fail("effort"));
    const command = yield* Effect.tryPromise({
      try: () => commandOf(setup, turn, pick),
      catch: () => fail("config"),
    });
    const search = "found" in turn;
    const own = !search && setup.ownSetup === true;
    const read = claudeReader(search, isAnyTyped(typedOf(setup)), own);
    return yield* runLines("claude", command, turn, read);
  });
