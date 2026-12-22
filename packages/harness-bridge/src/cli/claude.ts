// Claude Code, the person's own install, started for one turn with its own tools switched off.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Schema } from "effect";
import { type CliCommand, type Heard, readTool, runLines } from "./lines.ts";
import {
  cliEnv,
  CliFailure,
  type CliModel,
  type CliSetup,
  type CliTurn,
  instructions,
} from "./provider.ts";

const fail = (step: string) => new CliFailure({ provider: "claude", step });
const OURS = "mcp__applycalm";
const flags = [
  "-p",
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  "--verbose",
  "--strict-mcp-config",
  "--disable-slash-commands",
  "--no-session-persistence",
  "--no-chrome",
  "--permission-mode",
  "dontAsk",
  "--setting-sources",
  "",
];

const envOf = (setup: CliSetup) => ({
  ...cliEnv(setup.env, ["CLAUDE_CONFIG_DIR"]),
  DISABLE_AUTOUPDATER: "1",
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
});

async function commandOf(setup: CliSetup, turn: CliTurn, model: string): Promise<CliCommand> {
  const search = "found" in turn;
  const file = join(turn.cwd, "mcp.json");
  // The token goes in the environment, never on a command line another program can read.
  const applycalm = search
    ? undefined
    : { type: "http", url: turn.server.url, headers: { Authorization: "${APPLYCALM_MCP_AUTH}" } };
  const servers = { mcpServers: applycalm ? { applycalm } : {} };
  await writeFile(file, JSON.stringify(servers), { flag: "wx", mode: 0o600 });
  const prompt = join(turn.cwd, "prompt.md");
  await writeFile(prompt, instructions(turn), { flag: "wx", mode: 0o600 });
  const tools = search ? "WebSearch" : "";
  const pictures = search ? [] : (turn.pictures ?? []);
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
  return {
    program: setup.program,
    args: [
      ...flags,
      "--tools",
      tools,
      "--allowedTools",
      search ? tools : OURS,
      "--mcp-config",
      file,
      "--system-prompt-file",
      prompt,
      "--model",
      model,
    ],
    cwd: turn.cwd,
    env: {
      ...envOf(setup),
      ...(search
        ? {}
        : {
            APPLYCALM_MCP_AUTH: turn.server.authorization,
            MCP_TOOL_TIMEOUT: String(turn.server.toolTimeoutSec * 1000),
          }),
    },
    input: JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n",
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

/** True when the turn has the one kind of tool it may have, and ApplyCalm's own server answers. */
function locked(started: ReturnType<typeof event>, search: boolean): boolean {
  const { tools = [], mcp_servers: servers = [] } = started;
  if (search) return servers.length === 0 && tools.every((tool) => tool === "WebSearch");
  return (
    tools.length > 0 &&
    tools.every((tool) => tool.startsWith(`${OURS}__`)) &&
    servers.every(({ name, status }) => name === "applycalm" && status === "connected")
  );
}

/** What each line of Claude Code's output says, for a turn that searches or one that works. */
export const claudeReader =
  (search: boolean) =>
  (line: string): readonly Heard[] => {
    const read = event(line);
    if (read.type === "system" && read.subtype === "init")
      return [locked(read, search) ? { kind: "started" } : { kind: "failed", step: "lockdown" }];
    if (read.type === "user") {
      const addresses = search ? listed(read.tool_use_result) : [];
      return addresses.length > 0 ? [{ kind: "found", addresses }] : [];
    }
    if (read.type === "result")
      return read.subtype === "success" && read.is_error === false
        ? [{ kind: "ended" }]
        : [{ kind: "failed", step: "prompt" }];
    if (read.type !== "assistant") return [];
    const words = reply(read.message)
      .content.flatMap(({ type, text }) => (type === "text" && text ? [text] : []))
      .join("");
    return words.trim() === "" ? [] : [{ kind: "said", words }];
  };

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

export const runClaude = (setup: CliSetup, turn: CliTurn, model: string) =>
  Effect.gen(function* () {
    yield* signedIn(setup, turn.cwd);
    const command = yield* Effect.tryPromise({
      try: () => commandOf(setup, turn, model),
      catch: () => fail("config"),
    });
    return yield* runLines("claude", command, turn, claudeReader("found" in turn));
  });

const catalog = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      response: Schema.Struct({
        response: Schema.Struct({
          models: Schema.Array(Schema.Struct({ value: Schema.String, displayName: Schema.String })),
        }),
      }),
    }),
  ),
);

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
      args: [...flags, "--tools", "", "--mcp-config", '{"mcpServers":{}}'],
      cwd,
      env: envOf(setup),
      input: JSON.stringify(request) + "\n",
    });
    const answer = lines.find((line) => line.includes('"control_response"'));
    return yield* Effect.try({
      try: (): readonly CliModel[] =>
        catalog(answer ?? "").response.response.models.map(({ value, displayName }) => ({
          id: value,
          name: displayName,
        })),
      catch: () => fail("models"),
    });
  });
