// Antigravity and Kiro, each the person's own install, over the Agent Client Protocol.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { type AcpCommand, type AcpFailure, acpModels, runAcp } from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";
import { readTool } from "./lines.ts";
import { cliEnv, CliFailure, type CliSetup, instructions } from "./provider.ts";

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

// Every kind of tool Antigravity has, by the names its rules and its own calls use.
const REFUSED = [
  "command",
  "write_file",
  "read_url",
  "browser",
  "search_web",
  "web_search",
  "google_search",
  "search",
  "subagent",
].map((tool) => `${tool}(*)`);

// A settings folder of the run's own leaves out the person's rules, servers and saved permissions.
// Antigravity writes each server tool's description there and reads it before it calls the tool.
async function antigravity(setup: CliSetup, cwd: string, turn?: HarnessTurn) {
  const own = join(cwd, "gemini");
  const dir = join(own, "antigravity-cli");
  const work = join(cwd, "work");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await mkdir(work, { mode: 0o700 });
  await keepJson(join(dir, "settings.json"), {
    permissions: { allow: ["mcp(applycalm/*)", `read_file(${join(dir, "mcp")})`], deny: REFUSED },
  });
  return {
    program: setup.program,
    args: [
      "acp",
      "--gemini-dir",
      own,
      "--disable-telemetry",
      "--include-default-customizations=false",
    ],
    cwd: work,
    env: { ...cliEnv(setup.env), AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
    session: sessionOf(
      turn,
      turn && { antigravity: { systemPrompt: { append: instructions(turn) } } },
    ),
  } satisfies AcpCommand;
}

const AGENT = "applycalm";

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
    session: sessionOf(turn),
  } satisfies AcpCommand;
}

const commands = { antigravity, kiro };

const commandFor = (
  provider: AcpProvider,
  setup: CliSetup,
  cwd: string,
  turn?: HarnessTurn,
): Effect.Effect<AcpCommand, CliFailure> =>
  Effect.tryPromise({
    try: () => commands[provider](setup, cwd, turn),
    catch: () => new CliFailure({ provider, step: "config" }),
  });

const named = (provider: AcpProvider) => (failure: AcpFailure | CliFailure) =>
  failure instanceof CliFailure ? failure : new CliFailure({ provider, step: failure.step });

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
  model: string,
) =>
  Effect.gen(function* () {
    yield* signedIn(provider, setup, turn.cwd);
    const command = yield* commandFor(provider, setup, turn.cwd, turn);
    const select = [
      ...(provider === "kiro" ? [["mode", AGENT] as const, ["autopilot", "off"] as const] : []),
      ["model", model] as const,
    ];
    // The answer is kept even when closing the session fails, which leaves only the tool's history.
    const end = yield* runAcp({ ...command, select }, turn, model);
    if (end !== "completed")
      return yield* Effect.fail(new CliFailure({ provider, step: "prompt" }));
    return end;
  }).pipe(Effect.mapError(named(provider)));
