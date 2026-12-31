// Grok Build, the person's own install, started for one turn with its own tools refused, or with the
// person's own setup.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Option, Schema } from "effect";
import {
  besideTyped,
  type GivesWay,
  isAnyTyped,
  names,
  NOTHING_TYPED,
  withoutConnection,
  withVariables,
} from "../typed.ts";
import { runToEnd } from "./acp.ts";
import { grokOwnSetup } from "./grok-own-setup.ts";
import { type CliCommand, type Heard, readTool, runLines } from "./lines.ts";
import {
  cliEnv,
  CliFailure,
  type CliModel,
  type CliPick,
  type CliSetup,
  instructions,
  withInstructions,
} from "./provider.ts";
import { grokUsage } from "./usage.ts";
import type { HarnessTurn } from "../harness.ts";
import { limitOfError } from "../usage-limits.ts";

const fail = (step: string) => new CliFailure({ provider: "grok", step });

// How ApplyCalm speaks to Grok, whatever the person typed.
const CONNECTION = {
  alone: ["--trust"],
  withValue: ["--output-format", "--prompt-file", "--prompt-json", "--single", "-p"],
};
// Each of these lets Grok use tools of its own.
const FREES = ["--tools", "--allow", "--permission-mode", "--always-approve", "--yolo"];
const REFUSED = ["Bash", "Read", "Edit", "Write", "Grep", "WebFetch", "WebSearch"];

// Each argument of the lockdown, and the person's own that it gives way to. Grok keeps every tool
// when its list names none, so the list names the one that only takes notes.
const locks: readonly GivesWay[] = [
  [["--tools", "todo_write"], ...FREES],
  [["--permission-mode", "dontAsk"], "--permission-mode", "--always-approve", "--yolo"],
  [["--allow", "MCPTool(applycalm__*)"]],
  [REFUSED.flatMap((tool) => ["--deny", tool]), ...FREES],
  [["--disable-web-search"], "--disable-web-search", ...FREES],
  [["--no-subagents"], "--no-subagents", "--agents", "--agent"],
  [["--no-memory"], "--no-memory", "--experimental-memory"],
  [["--no-plan"], "--no-plan"],
];
const PROMPTS = ["--system-prompt", "--system-prompt-file", "--system-prompt-override"];

const typedOf = ({ typed = NOTHING_TYPED }: CliSetup) => typed;

// Grok would count each turn for its makers and can send them all of it, or keep it on their site,
// beside what the model needs. The run's own folder has no settings of the person's that say no.
const QUIET = {
  GROK_DISABLE_AUTOUPDATER: "1",
  DISABLE_TELEMETRY: "1",
  GROK_TELEMETRY_ENABLED: "false",
  GROK_TELEMETRY_TRACE_UPLOAD: "false",
  GROK_STORAGE_MODE: "local",
};

/** The folder of the person's Grok, with `home` as theirs where none is known. */
function theirFolder(setup: CliSetup, home: string) {
  const { GROK_HOME, HOME, USERPROFILE } = withVariables(setup.env, typedOf(setup).variables);
  return GROK_HOME ?? join(HOME ?? USERPROFILE ?? home, ".grok");
}

// Grok loads servers, hooks and plugins from its own folder, and those of other agents from the home
// folder, so both are the run's own. Only the file of the person's sign-in stays where it is.
function envOf(setup: CliSetup, home: string, cwd: string) {
  const { variables } = typedOf(setup);
  const theirs = theirFolder(setup, home);
  const ours = {
    ...cliEnv(setup.env),
    HOME: home,
    USERPROFILE: home,
    GROK_HOME: join(cwd, "grok"),
    GROK_AUTH_PATH: join(theirs, "auth.json"),
    ...QUIET,
  };
  return withVariables(ours, variables);
}

const quoted = (value: string) => JSON.stringify(value);

async function commandOf(setup: CliSetup, turn: HarnessTurn, pick: CliPick): Promise<CliCommand> {
  const home = join(turn.cwd, "home");
  await mkdir(home, { mode: 0o700 });
  await mkdir(join(turn.cwd, ".grok"), { mode: 0o700 });
  const keep = async (name: string, text: string) => {
    const file = join(turn.cwd, name);
    await writeFile(file, text, { flag: "wx", mode: 0o600 });
    return file;
  };
  // The token goes in the environment, never in a file or on a command line.
  await keep(
    join(".grok", "config.toml"),
    [
      "[mcp_servers.applycalm]",
      `url = ${quoted(turn.server.url)}`,
      'headers = { "Authorization" = "${APPLYCALM_MCP_AUTH}" }',
      `tool_timeout_sec = ${turn.server.toolTimeoutSec}`,
      "",
    ].join("\n"),
  );
  const prompt = await keep("prompt.md", instructions(turn));
  const { args } = typedOf(setup);
  const told = names(args, ...PROMPTS) ? withInstructions(turn) : turn;
  const task = await keep("task.md", "ApplyCalm task:\n" + told.task);
  return {
    program: setup.program,
    args: [
      "--trust",
      "--prompt-file",
      task,
      "--output-format",
      "stream-json",
      ...besideTyped(args, [
        [["--system-prompt-file", prompt], ...PROMPTS],
        [["--model", pick.model], "--model", "-m"],
        ...(pick.effort === undefined
          ? []
          : [[["--reasoning-effort", pick.effort], "--reasoning-effort", "--effort"] as const]),
        ...locks,
      ]),
      ...withoutConnection(args, CONNECTION),
    ],
    cwd: turn.cwd,
    env: { ...envOf(setup, home, turn.cwd), APPLYCALM_MCP_AUTH: turn.server.authorization },
  };
}

const event = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.String,
      subtype: Schema.optionalKey(Schema.String),
      message: Schema.optionalKey(Schema.Unknown),
      is_error: Schema.optionalKey(Schema.Boolean),
      tool_call: Schema.optionalKey(Schema.Unknown),
      result: Schema.optionalKey(Schema.Unknown),
      error: Schema.optionalKey(Schema.Unknown),
      api_error_status: Schema.optionalKey(Schema.Unknown),
      usage: Schema.optionalKey(Schema.Unknown),
      modelUsage: Schema.optionalKey(Schema.Unknown),
      total_cost_usd: Schema.optionalKey(Schema.Unknown),
      cost_is_partial: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
const reply = Schema.decodeUnknownSync(
  Schema.Struct({ content: Schema.Array(Schema.Struct({ text: Schema.String })) }),
);

const calls = Schema.decodeUnknownOption(
  Schema.Struct({
    function: Schema.Struct({ name: Schema.String, arguments: Schema.optionalKey(Schema.String) }),
  }),
);
// A call through Grok's own door names the server's tool and holds its input. The other forms read
// the input from a file, so a key beyond these two is refused.
const door = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ tool_name: Schema.String, tool_input: Schema.optionalKey(Schema.Unknown) }),
  ),
  { onExcessProperty: "error" },
);
const OURS = "applycalm__";
// These two only list the server's tools and keep the agent's own notes.
const HARMLESS = new Set(["search_tool", "todo_write"]);

function allows(tool: unknown) {
  const call = Option.getOrUndefined(calls(tool))?.function;
  if (!call) return false;
  if (HARMLESS.has(call.name) || call.name.startsWith(OURS)) return true;
  if (call.name !== "use_tool") return false;
  return Option.getOrUndefined(door(call.arguments))?.tool_name.startsWith(OURS) ?? false;
}

/**
 * What each line of Grok's output says. Any tool but ApplyCalm's ends the turn, unless the person
 * `typed` arguments or variables, which can give Grok tools of its own.
 */
export function grokReader(line: string, typed = false): readonly Heard[] {
  const read = event(line);
  if (read.type === "system" && read.subtype === "init") return [{ kind: "started" }];
  if (read.type === "tool_call")
    return typed || allows(read.tool_call) ? [] : [{ kind: "failed", step: "lockdown" }];
  if (read.type === "result")
    return [
      ...grokUsage(read),
      read.subtype === "success" && read.is_error === false
        ? { kind: "ended" }
        : { kind: "failed", step: "prompt", limit: limitOfError(read) },
    ];
  if (read.type !== "assistant") return [];
  const words = reply(read.message)
    .content.map(({ text }) => text)
    .join("");
  return words.trim() === "" ? [] : [{ kind: "said", words }];
}

const hello = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      result: Schema.Struct({
        _meta: Schema.Struct({
          modelState: Schema.Struct({
            availableModels: Schema.Array(
              Schema.Struct({
                modelId: Schema.String,
                _meta: Schema.Struct({
                  supportsReasoningEffort: Schema.Boolean,
                  reasoningEfforts: Schema.optionalKey(
                    Schema.Array(Schema.Struct({ value: Schema.String })),
                  ),
                }),
              }),
            ),
          }),
        }),
      }),
    }),
  ),
);

/**
 * The levels of each model, which Grok names as it greets a client of its agent, and only there. No
 * session starts. A version that greets in another way names none.
 */
const grokLevels = (setup: CliSetup, cwd: string) =>
  readTool("grok", {
    program: setup.program,
    args: ["agent", "stdio"],
    cwd,
    env: envOf(setup, cwd, cwd),
    input:
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: 1, clientCapabilities: {} },
      }) + "\n",
  }).pipe(
    Effect.map((lines) => {
      const greeting = lines.flatMap((line) => Option.toArray(hello(line)))[0];
      if (!greeting) return new Map<string, readonly string[]>();
      const { _meta: meta } = greeting.result;
      return new Map(
        meta.modelState.availableModels.map((model) => {
          const { _meta: of } = model;
          const values = (of.reasoningEfforts ?? []).map(({ value }) => value);
          return [model.modelId, of.supportsReasoningEffort ? values : []];
        }),
      );
    }),
  );

/** The models `grok models` lists, which also says when nobody is signed in. */
const listedModels = (setup: CliSetup, cwd: string) =>
  readTool("grok", {
    program: setup.program,
    args: ["models"],
    cwd,
    env: envOf(setup, cwd, cwd),
  }).pipe(
    Effect.flatMap((lines) => {
      if (lines.some((line) => /not authenticated|not signed in/iu.test(line)))
        return Effect.fail(fail("sign-in"));
      const models = lines.flatMap((line): CliModel[] => {
        const id = /^\s*[*-]\s+(\S+)/u.exec(line)?.[1];
        return id === undefined ? [] : [{ id, name: id }];
      });
      return models.length > 0 ? Effect.succeed(models) : Effect.fail(fail("models"));
    }),
  );

export const grokModels = (setup: CliSetup, cwd: string) =>
  Effect.gen(function* () {
    const models = yield* listedModels(setup, cwd);
    // Models without levels still run, so a failed read of the levels leaves them unsaid.
    const levels = yield* Effect.option(grokLevels(setup, cwd));
    return models.map((model): CliModel => {
      const reasoningEfforts = Option.getOrUndefined(levels)?.get(model.id);
      return { ...model, ...(reasoningEfforts ? { reasoningEfforts } : {}) };
    });
  });

// A leader is a Grok at work already, with the person's settings and none of the run's.
const OWN_CONNECTION = { ...CONNECTION, alone: [...CONNECTION.alone, "--leader", "--no-leader"] };

/** A turn with the person's own setup, for which Grok speaks the Agent Client Protocol and asks. */
const runOwnSetup = (setup: CliSetup, turn: HarnessTurn, pick: CliPick) =>
  Effect.gen(function* () {
    const { args, variables } = typedOf(setup);
    const theirs = theirFolder(setup, turn.cwd);
    const env = { ...cliEnv(setup.env), ...QUIET, GROK_AUTH_PATH: join(theirs, "auth.json") };
    const typed = { args: withoutConnection(args, OWN_CONNECTION), variables };
    // A stop waits for these files, as one written after it would bring back the run's folder.
    const command = yield* Effect.uninterruptible(
      Effect.tryPromise({
        try: () => grokOwnSetup({ program: setup.program, env, typed, theirs, turn, pick }),
        catch: () => fail("config"),
      }),
    );
    return yield* runToEnd("grok", command, withInstructions(turn), pick.model);
  });

export const runGrok = (setup: CliSetup, turn: HarnessTurn, pick: CliPick) =>
  Effect.gen(function* () {
    if (turn.pictures?.length) return yield* Effect.fail(fail("pictures"));
    if (setup.ownSetup === true) return yield* runOwnSetup(setup, turn, pick);
    yield* listedModels(setup, turn.cwd);
    const typed = typedOf(setup);
    const decided = names(typed.args, "--model", "-m", "--reasoning-effort", "--effort");
    if (pick.effort !== undefined && !decided) {
      const levels = (yield* grokLevels(setup, turn.cwd)).get(pick.model);
      if (!levels?.includes(pick.effort)) return yield* Effect.fail(fail("effort"));
    }
    const command = yield* Effect.tryPromise({
      try: () => commandOf(setup, turn, pick),
      catch: () => fail("config"),
    });
    return yield* runLines("grok", command, turn, (line) => grokReader(line, isAnyTyped(typed)));
  });
