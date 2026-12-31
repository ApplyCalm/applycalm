// Antigravity and Kiro, each the person's own install, over the Agent Client Protocol.
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { Effect, Option, Schema } from "effect";
import {
  type AcpCommand,
  type AcpFailure,
  acpModels,
  runAcp,
  type Selection,
} from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";
import {
  besideTyped,
  isAnyTyped,
  names,
  NOTHING_TYPED,
  withoutConnection,
  withVariables,
} from "../typed.ts";
import { antigravityOwnSetup, kiroOwnSetup } from "./acp-own-setup.ts";
import { AGENT, sessionOf } from "./acp-session.ts";
import { readTool } from "./lines.ts";
import {
  cliEnv,
  CliFailure,
  type CliPick,
  type CliProvider,
  type CliSetup,
  instructions,
  withInstructions,
} from "./provider.ts";

type AcpProvider = "antigravity" | "kiro";

const typedOf = ({ typed = NOTHING_TYPED }: CliSetup) => typed;
// What would sign the tool in or end it, where ApplyCalm speaks to it. Antigravity takes each flag
// with one dash too. Kiro has no page to ask in, so its way of signing in stays the saved one.
const CONNECTION = {
  antigravity: { alone: ["--login", "-login", "--worker", "-worker"], withValue: [] },
  kiro: { alone: ["--login"], withValue: ["--auth-method", "--authMethod"] },
};
const argsOf = (provider: keyof typeof CONNECTION, setup: CliSetup) =>
  withoutConnection(typedOf(setup).args, CONNECTION[provider]);

/** The few variables a tool gets, with the person's own over them. */
const envOf = (setup: CliSetup, ours: Readonly<Record<string, string>> = {}) =>
  withVariables({ ...cliEnv(setup.env), ...ours }, typedOf(setup).variables);

/** What a person types can give a tool more than ApplyCalm's, so then no call of one ends the turn. */
const watched = <Allows>(setup: CliSetup, allows: Allows) =>
  isAnyTyped(typedOf(setup)) ? {} : { allows };

// Each of these picks another agent for the turn, or lets it use tools ApplyCalm's agent leaves out.
const FREES: Record<AcpProvider, readonly string[]> = {
  antigravity: ["--agent", "--gemini-dir", "--dangerously-skip-permissions"],
  kiro: ["--agent", "--agent-engine", "--trust-all-tools", "-a", "--trust-tools"],
};

/** Whether the person's arguments take the place of ApplyCalm's own agent. */
const ownAgent = (provider: AcpProvider, setup: CliSetup) =>
  names(typedOf(setup).args, ...FREES[provider]);

const keepJson = (file: string, value: unknown) =>
  writeFile(file, JSON.stringify(value), { flag: "wx", mode: 0o600 });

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
  const args = argsOf("antigravity", setup);
  const theirs = ownAgent("antigravity", setup);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await mkdir(agents, { recursive: true, mode: 0o700 });
  await mkdir(work, { mode: 0o700 });
  await keepJson(join(dir, "settings.json"), {
    agentMode: "default",
    toolPermission: "request-review",
    allowNonWorkspaceAccess: "off",
    permissions: {
      allow: [`mcp(${AGENT}/*)`, `read_file(${results})`],
      deny: theirs ? [] : REFUSED,
    },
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
      ...besideTyped(args, [
        [["--agent", AGENT], ...FREES.antigravity],
        [["--gemini-dir", own], "--gemini-dir"],
        [["--disable-telemetry"], "--disable-telemetry"],
        [["--include-default-customizations=false"], "--include-default-customizations"],
      ]),
      ...args,
    ],
    cwd: work,
    env: envOf(setup, QUIET),
    // The tools' schemas go in the prompt, as the agent may not read the folder they are saved in.
    session: sessionOf(turn, turn && { antigravity: { forceAllToolsEager: true } }),
    ...watched(setup, antigravityAllows(results)),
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
  const args = argsOf("kiro", setup);
  return {
    program: setup.program,
    args: [
      "acp",
      ...besideTyped(args, [[["--agent-engine=v3"], "--agent-engine"], [["--auth-method=cli"]]]),
      ...args,
    ],
    cwd,
    env: envOf(setup),
    // The v3 engine refuses `--agent` and takes the session's first agent here.
    session: sessionOf(turn, ownAgent("kiro", setup) ? undefined : { kiro: { modeId: AGENT } }),
    ...watched(setup, kiroAllows),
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

/** What an agent starts with that the person's own setup does not change. */
const PARTS: Record<AcpProvider, Pick<AcpCommand, "levels" | "steers">> = {
  antigravity: { levels: "thought_level", steers: steersFrom },
  kiro: { levels: "effortLevel", steers: () => "kiro" },
};
// Antigravity's own updater would run beside the turn.
const QUIET = { AGY_CLI_DISABLE_AUTO_UPDATE: "true" };

const commands = { antigravity, kiro };
const ownSetups = { antigravity: antigravityOwnSetup, kiro: kiroOwnSetup };

async function commandOf(
  provider: AcpProvider,
  setup: CliSetup,
  cwd: string,
  turn?: HarnessTurn,
): Promise<AcpCommand> {
  if (turn === undefined || setup.ownSetup !== true)
    return { ...(await commands[provider](setup, cwd, turn)), ...PARTS[provider] };
  const env = envOf(setup, provider === "antigravity" ? QUIET : {});
  const start = { program: setup.program, args: argsOf(provider, setup), env, turn };
  return { ...(await ownSetups[provider](start)), ...PARTS[provider] };
}

const commandFor = (
  ...asked: Parameters<typeof commandOf>
): Effect.Effect<AcpCommand, CliFailure> =>
  Effect.tryPromise({
    try: () => commandOf(...asked),
    catch: () => new CliFailure({ provider: asked[0], step: "config" }),
  });

const partsOf = ({ step, limit }: AcpFailure) => ({ step, ...(limit ? { limit } : {}) });
const named = (provider: CliProvider) => (failure: AcpFailure | CliFailure) =>
  failure instanceof CliFailure ? failure : new CliFailure({ ...partsOf(failure), provider });

/** Runs a turn on the tool of `provider` to its end, which any end but its own fails. */
export const runToEnd = (
  provider: CliProvider,
  command: AcpCommand,
  turn: HarnessTurn,
  model: string,
) =>
  Effect.gen(function* () {
    const end = yield* runAcp(command, turn, model);
    if (end !== "completed")
      return yield* Effect.fail(new CliFailure({ provider, step: "prompt" }));
    return end;
  }).pipe(Effect.mapError(named(provider)));

// Kiro opens a browser to sign in when a signed-out person starts anything but this command.
const signedIn = (provider: AcpProvider, setup: CliSetup, cwd: string) =>
  provider !== "kiro"
    ? Effect.void
    : readTool(provider, {
        program: setup.program,
        args: ["whoami", "--format", "json"],
        cwd,
        env: envOf(setup),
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

// Kiro asks for nothing while this is on.
const ASKS: Selection = ["autopilot", "off"];

/** The options ApplyCalm sets on a session, without those the person's arguments decide. */
function selectionOf(provider: AcpProvider, setup: CliSetup, model: string): readonly Selection[] {
  const picked: Selection[] = names(typedOf(setup).args, "--model") ? [] : [["model", model]];
  if (provider !== "kiro") return picked;
  if (setup.ownSetup === true) return [ASKS, ...picked];
  return ownAgent("kiro", setup) ? picked : [["mode", AGENT], ASKS, ...picked];
}

export const runAcpCli = (
  provider: AcpProvider,
  setup: CliSetup,
  turn: HarnessTurn,
  { model, effort }: CliPick,
) =>
  Effect.gen(function* () {
    yield* signedIn(provider, setup, turn.cwd);
    const command = yield* commandFor(provider, setup, turn.cwd, turn);
    const select = selectionOf(provider, setup, model);
    // Another agent than ApplyCalm's has none of its instructions, so they go before the task.
    const own = setup.ownSetup === true || ownAgent(provider, setup);
    const told = own ? withInstructions(turn) : turn;
    const shown = provider === "kiro" ? withoutNotes(told) : told;
    return yield* runToEnd(provider, { ...command, select, effort }, shown, model);
  });
