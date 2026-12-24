// Antigravity and Kiro, each the person's own install, over the Agent Client Protocol.
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { Effect, Option, Schema } from "effect";
import { type AcpCommand, type AcpFailure, acpModels, runAcp } from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";
import { readTool } from "./lines.ts";
import { cliEnv, CliFailure, type CliPick, type CliSetup, instructions } from "./provider.ts";

type AcpProvider = "antigravity" | "kiro";

const sessionOf = (turn: HarnessTurn | undefined, meta?: Record<string, unknown>) => ({
  mcpServers: turn
    ? [
        {
          type: "http" as const,
          name: "applycalm",
          url: turn.server.url,
          headers: [{ name: "Authorization", value: turn.server.authorization }],
        },
      ]
    : [],
  ...(meta ? { _meta: meta } : {}),
});

const keepJson = (file: string, value: unknown) =>
  writeFile(file, JSON.stringify(value), { flag: "wx", mode: 0o600 });

const AGENT = "applycalm";

// Antigravity asks before any other file is read, and the client turns every request down.
const REFUSED = ["command", "write_file", "read_url", "execute_url"].map((tool) => `${tool}(*)`);

// Antigravity keeps these four whatever the agent's tool list says. None reaches past ApplyCalm's own server.
const KEPT = new Set(["manage_task", "list_resources", "read_resource", "update_steps"]);
const calls = Schema.decodeUnknownOption(
  Schema.Struct({
    name: Schema.optionalKey(Schema.NullOr(Schema.String)),
    rawInput: Schema.optionalKey(
      Schema.NullOr(
        Schema.Struct({
          ServerName: Schema.optionalKey(Schema.String),
          Path: Schema.optionalKey(Schema.String),
        }),
      ),
    ),
  }),
);

// Whether a tool Antigravity says it called is ApplyCalm's, one that only keeps its notes, or a read
// of a result it saved in `results`.
const antigravityAllows = (results: string) => (update: unknown) => {
  const call = Option.getOrUndefined(calls(update));
  if (!call) return false;
  if (!call.name) return undefined;
  if (KEPT.has(call.name) || call.name.startsWith(`mcp_${AGENT}_`)) return true;
  const path = call.rawInput?.Path;
  if (call.name === "read_file" && path !== undefined)
    return isAbsolute(path) && resolve(path).startsWith(results + sep);
  return call.name === "call_mcp_tool" && call.rawInput?.ServerName === AGENT;
};

// The first version that reads a prompt sent while it works in the same turn (T3 Code's source).
const steersFrom = (version = "") => {
  const [major = 0, minor = 0] = version.split(".").map(Number);
  return major > 1 || (major === 1 && minor >= 5) ? ("prompt" as const) : undefined;
};

// An agent of the run's own lists one tool, so Antigravity has no shell, web, writing or helper tool.
// It reads files because Antigravity saves a long result to one and shows the agent only its path.
// A settings folder of the run's own leaves out the person's rules, servers and permissions, and
// the default mode has no automatic approver.
async function antigravity(setup: CliSetup, cwd: string, turn?: HarnessTurn) {
  const own = join(cwd, "gemini");
  const dir = join(own, "antigravity-cli");
  const results = join(dir, "brain");
  const agents = join(own, "config", "agents");
  const work = join(cwd, "work");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await mkdir(agents, { recursive: true, mode: 0o700 });
  await mkdir(work, { mode: 0o700 });
  await keepJson(join(dir, "settings.json"), {
    agentMode: "default",
    toolPermission: "request-review",
    allowNonWorkspaceAccess: "off",
    permissions: { allow: [`mcp(${AGENT}/*)`, `read_file(${results})`], deny: REFUSED },
  });
  const agent = [
    "---",
    `name: ${AGENT}`,
    "description: Prepares one job application.",
    "tools: [read_file]",
    "excludeDefaultComponents: true",
    "mainAgent: true",
    "subagent: false",
    'commandExecutionPolicy: "off"',
    "---",
    turn ? instructions(turn) : "",
  ].join("\n");
  await writeFile(join(agents, `${AGENT}.md`), agent, { flag: "wx", mode: 0o600 });
  return {
    program: setup.program,
    args: [
      "acp",
      "--agent",
      AGENT,
      "--gemini-dir",
      own,
      "--disable-telemetry",
      "--include-default-customizations=false",
    ],
    cwd: work,
    env: { ...cliEnv(setup.env), AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
    // The tools' schemas go in the prompt, as the agent may not read the folder they are saved in.
    session: sessionOf(turn, turn && { antigravity: { forceAllToolsEager: true } }),
    allows: antigravityAllows(results),
    levels: "thought_level",
    steers: steersFrom,
  } satisfies AcpCommand;
}

const kiroCalls = Schema.decodeUnknownOption(
  Schema.Struct({ rawInput: Schema.Struct({ tool_id: Schema.String }) }),
);
// Kiro fetches a company account's settings as a call of its own when a session starts.
const kiroOwn = Schema.is(
  Schema.Struct({
    _meta: Schema.Struct({ kiro: Schema.Struct({ toolId: Schema.Literal("fetch_cloud_config") }) }),
  }),
);
const kiroAllows = (update: unknown) =>
  kiroOwn(update) ||
  Option.getOrUndefined(kiroCalls(update))?.rawInput.tool_id.startsWith(`${AGENT}::`);

// An agent of the run's own names the one server it may use, so Kiro's built-in tools are left out.
async function kiro(setup: CliSetup, cwd: string, turn?: HarnessTurn) {
  const agents = join(cwd, ".kiro", "agents");
  await mkdir(agents, { recursive: true, mode: 0o700 });
  await keepJson(join(agents, `${AGENT}.json`), {
    name: AGENT,
    prompt: turn ? instructions(turn) : "",
    tools: ["@applycalm"],
    includeMcpJson: false,
    permissions: {
      rules: [{ capability: "mcp", match: ["applycalm/*"], effect: "allow" }],
    },
  });
  return {
    program: setup.program,
    args: ["acp", "--agent-engine=v3", "--auth-method=cli"],
    cwd,
    env: cliEnv(setup.env),
    // The v3 engine refuses `--agent` and takes the session's first agent here.
    session: sessionOf(turn, { kiro: { modeId: AGENT } }),
    allows: kiroAllows,
    levels: "effortLevel",
    steers: () => "kiro",
  } satisfies AcpCommand;
}

// Kiro's agent notes for Kiro's own screen that it read the words, at the end of its reply.
const withoutNotes = (turn: HarnessTurn): HarnessTurn => ({
  ...turn,
  said: async (words) => {
    const said = words.replaceAll(/\s*\[STEERING steer-[^\]]*\]/g, "");
    if (said.trim() !== "") await turn.said?.(said);
  },
});

const commands = { antigravity, kiro };

const commandFor = (
  provider: AcpProvider,
  setup: CliSetup,
  cwd: string,
  turn?: HarnessTurn,
): Effect.Effect<AcpCommand, CliFailure> =>
  Effect.tryPromise({
    try: (): Promise<AcpCommand> => commands[provider](setup, cwd, turn),
    catch: () => new CliFailure({ provider, step: "config" }),
  });

const partsOf = ({ step, limit }: AcpFailure) => ({ step, ...(limit ? { limit } : {}) });
const named = (provider: AcpProvider) => (failure: AcpFailure | CliFailure) =>
  failure instanceof CliFailure ? failure : new CliFailure({ ...partsOf(failure), provider });

// Kiro opens a browser to sign in when a signed-out person starts anything but this command.
const signedIn = (provider: AcpProvider, setup: CliSetup, cwd: string) =>
  provider !== "kiro"
    ? Effect.void
    : readTool(provider, {
        program: setup.program,
        args: ["whoami", "--format", "json"],
        cwd,
        env: cliEnv(setup.env),
      }).pipe(
        Effect.flatMap((lines) =>
          lines.some((line) => line.includes('"accountType"'))
            ? Effect.void
            : Effect.fail(new CliFailure({ provider, step: "sign-in" })),
        ),
      );

export const acpCliModels = (provider: AcpProvider, setup: CliSetup, cwd: string) =>
  signedIn(provider, setup, cwd).pipe(
    Effect.andThen(commandFor(provider, setup, cwd)),
    Effect.flatMap((command) => acpModels(command)),
    Effect.mapError(named(provider)),
  );

export const runAcpCli = (
  provider: AcpProvider,
  setup: CliSetup,
  turn: HarnessTurn,
  { model, effort }: CliPick,
) =>
  Effect.gen(function* () {
    yield* signedIn(provider, setup, turn.cwd);
    const command = yield* commandFor(provider, setup, turn.cwd, turn);
    const select = [
      ...(provider === "kiro" ? [["mode", AGENT] as const, ["autopilot", "off"] as const] : []),
      ["model", model] as const,
    ];
    const shown = provider === "kiro" ? withoutNotes(turn) : turn;
    const end = yield* runAcp({ ...command, select, effort }, shown, model);
    if (end !== "completed")
      return yield* Effect.fail(new CliFailure({ provider, step: "prompt" }));
    return end;
  }).pipe(Effect.mapError(named(provider)));
