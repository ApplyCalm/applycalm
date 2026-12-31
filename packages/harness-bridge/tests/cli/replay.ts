// Stands in for a provider's command line tool: node replay.ts <folder> <tool> <args...>. It answers
// as the tool does, writes what it was given to files in the folder, and calls no AI.
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { askingClaude } from "./replay-asks.ts";
import { askingAgent } from "./replay-permits.ts";
import { steeredAgent, steeredClaude } from "./replay-steer.ts";
import { signIn, signOut } from "./replay-sign-in.ts";

const [folder = "", tool = "", ...args] = process.argv.slice(2);
const print = (value: object) => process.stdout.write(JSON.stringify(value) + "\n");
const signedOut = ["signed-out", `${tool}-signed-out`].some((name) =>
  existsSync(join(folder, name)),
);
const model = args[args.indexOf("--model") + 1] ?? "";
appendFileSync(join(folder, "calls"), JSON.stringify([tool, ...args]) + "\n");
const say = (text: string) =>
  print({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });

const LIMIT = "You've hit your session limit · resets 3pm";
const COUNTED = { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30 };
/** Claude Code tells of the limit, then says so in the place of a reply. */
function limited() {
  const info = { rateLimitType: "five_hour", utilization: 1, resetsAt: 1_800_000_000 };
  print({ type: "rate_limit_event", rate_limit_info: { status: "rejected", ...info } });
  const content = [{ type: "text", text: LIMIT }];
  print({ type: "assistant", message: { role: "assistant", content }, error: "rate_limit" });
}

async function claude() {
  if (args[0] === "auth") return print({ loggedIn: !signedOut });
  // The app keeps a turn's input open for more words, so this one is written before it is read.
  if (args.includes("--model")) writeFileSync(join(folder, "run-env"), JSON.stringify(process.env));
  if (model.startsWith("steer")) return steeredClaude(folder, model);
  if (model.startsWith("asks")) return askingClaude(folder, model);
  const input = readFileSync(0, "utf8");
  if (input.includes("control_request"))
    return print({
      type: "control_response",
      response: {
        response: {
          models: [
            {
              value: "opus",
              displayName: "Opus",
              supportsEffort: true,
              supportedEffortLevels: ["low", "high", "max"],
            },
            { value: "haiku", displayName: "Haiku" },
          ],
        },
      },
    });
  writeFileSync(join(folder, "input"), input);
  writeFileSync(join(folder, "env"), JSON.stringify(process.env));
  const search = args.includes("WebSearch");
  const tools = search ? ["WebSearch"] : ["mcp__applycalm__ac_ping"];
  // A tool asked to stop can still have words to print.
  process.once("SIGTERM", () => {
    say("Late");
    process.stdout.write("", () => process.exit());
  });
  if (model !== "unlisted")
    print({
      type: "system",
      subtype: "init",
      tools: model === "shell" ? [...tools, "Bash"] : tools,
      mcp_servers: search ? [] : [{ name: "applycalm", status: "connected" }],
    });
  say("First\u2028words");
  if (search) {
    const page = { title: "Role", url: "https://jobs.example/role" };
    const results = [{ tool_use_id: "one", content: [page] }, "See https://other.example/"];
    print({ type: "user", message: {}, tool_use_result: { query: "role", results } });
  }
  say("https://jobs.example/role");
  if (model === "waits") return new Promise<void>((done) => setTimeout(done, 60_000));
  if (model === "limit") limited();
  if (model !== "cut")
    print({
      type: "result",
      subtype: "success",
      is_error: model === "error" || model === "limit",
      ...(model === "limit" ? { api_error_status: 429, result: LIMIT } : {}),
      ...(model === "counted" ? { modelUsage: { counted: COUNTED } } : {}),
    });
}

const use = (name: string, input: object) => ({
  function: { name, arguments: JSON.stringify(input) },
});

/** Grok names each model's levels only as it greets a client of its agent. */
function grokLevels() {
  const levels = ["high", "low"].map((value) => ({ value, label: value }));
  const availableModels = [
    { modelId: "grok-one", _meta: { supportsReasoningEffort: true, reasoningEfforts: levels } },
    { modelId: "grok-two", _meta: { supportsReasoningEffort: false } },
  ];
  if (!existsSync(join(folder, "old-grok")))
    print({ jsonrpc: "2.0", id: 1, result: { _meta: { modelState: { availableModels } } } });
}

async function grok() {
  if (args[0] === "models") {
    writeFileSync(join(folder, "models-pid"), String(process.pid));
    if (existsSync(join(folder, "slow-models")))
      return new Promise<void>((done) => setTimeout(done, 60_000));
    const first = signedOut ? "You are not authenticated." : "Signed in.";
    const odd = join(folder, "models");
    const list = existsSync(odd)
      ? readFileSync(odd, "utf8")
      : "  * grok-one (default)\n  - grok-two\n";
    process.stdout.write(`${first}\n\nAvailable models:\n${list}`);
    // As when an update of the tool takes its program away for a moment.
    if (existsSync(join(folder, "goes-away"))) rmSync(join(folder, tool));
    return;
  }
  if (args[0] === "agent") return grokLevels();
  // With the person's own setup, a turn is a session of the same agent.
  if (args.includes("agent")) return agent();
  writeFileSync(join(folder, "env"), JSON.stringify(process.env));
  process.once("SIGTERM", () => {
    writeFileSync(join(folder, "wound-down"), "");
    process.exit();
  });
  print({ type: "system", subtype: "init", model });
  const calls: Record<string, object> = {
    shell: { shellToolCall: { args: {} } },
    read: use("grep", { pattern: "word" }),
    server: use("use_tool", { tool_name: "other__send", tool_input: {} }),
    file: use("use_tool", { tool_name: "applycalm__ac_ping", tool_input_file: "/sample.json" }),
  };
  const turn = calls[model] ? [calls[model]] : [use("search_tool", { query: "ping" })];
  for (const call of [
    ...turn,
    use("use_tool", { tool_name: "applycalm__ac_ping", tool_input: {} }),
  ])
    print({ type: "tool_call", subtype: "started", call_id: "one", tool_call: call });
  if (calls[model]) return new Promise<void>((done) => setTimeout(done, 60_000));
  say("Filled");
  const refused = { subtype: "error", is_error: true, result: "429 Too Many Requests" };
  const ended = model === "limit" ? refused : { subtype: "success", is_error: false };
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30 };
  const counted = model === "counted" ? { usage, modelUsage: { counted: COUNTED } } : {};
  print({ type: "result", ...ended, ...counted });
}

const option = (id: string, currentValue: string, values: readonly string[]) => ({
  id,
  name: id,
  type: "select",
  currentValue,
  options: values.map((value) => ({ value, name: value })),
});

/** The calls a turn reports, in each tool's own shape. A file named "strays" adds one reading a path. */
function agentCalls() {
  const strays = join(folder, "strays");
  const { path, id } = existsSync(strays) ? JSON.parse(readFileSync(strays, "utf8")) : {};
  const unnamed = { title: "File", name: null, rawInput: null };
  const own =
    tool === "kiro"
      ? { title: "@applycalm/ac_ping", rawInput: { tool_id: "applycalm::ac_ping", arguments: {} } }
      : {
          title: "MCP Tool ac_ping",
          name: "call_mcp_tool",
          rawInput: { Arguments: {}, ServerName: "applycalm", ToolName: "ac_ping" },
        };
  const foreign =
    tool === "kiro"
      ? { title: "@applycalm/ac_ping", rawInput: { tool_id: "shell", path } }
      : { title: "File sample.txt", name: "read_file", rawInput: { Path: path } };
  const calls = [{ toolCallId: "own", status: "in_progress", ...own }];
  const stray = path === "unnamed" ? unnamed : foreign;
  return path ? [...calls, { toolCallId: id, status: "in_progress", ...stray }] : calls;
}

/** What Grok's agent counts as it answers a prompt, where the input holds what a cache had. */
const ofPrompt = {
  inputTokens: 40,
  outputTokens: 20,
  totalTokens: 60,
  cachedReadTokens: 30,
  cacheCreationTokens: 0,
  reasoningTokens: 4,
};
const GROK_USED = { ...ofPrompt, modelUsage: { counted: ofPrompt } };

const HELLO = { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { close: {} } } };
const chosen = new Map([
  ["model", "one"],
  ["mode", "default"],
  ["autopilot", "on"],
  ["memoryReflection", "on"],
]);
const LEVELS = new Map([
  ["kiro", "effortLevel"],
  ["grok", "reasoning_effort"],
]);
const LEVEL = LEVELS.get(tool) ?? "thought_level";
/** The levels of a model come and go with it. The model named one has none. */
const levels = () =>
  chosen.get("model") === "two"
    ? [option(LEVEL, chosen.get(LEVEL) ?? "medium", ["low", "medium", "high"])]
    : [];
const options = () => [
  ...levels(),
  option("model", chosen.get("model") ?? "", ["one", "two"]),
  option("mode", chosen.get("mode") ?? "", ["default", "applycalm"]),
  option("autopilot", chosen.get("autopilot") ?? "", ["on", "off"]),
  // Kiro had none at first.
  ...(existsSync(join(folder, "no-memory"))
    ? []
    : [option("memoryReflection", chosen.get("memoryReflection") ?? "", ["on", "off"])]),
];

const tell = (update: object) =>
  print({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });

/** What the agent tells of its calls in a turn, and its last words. */
function reportsWork() {
  if (existsSync(join(folder, "strays")))
    tell({
      sessionUpdate: "agent_message_chunk",
      messageId: "before",
      content: { type: "text", text: "Reading" },
    });
  for (const call of agentCalls()) tell({ sessionUpdate: "tool_call", ...call });
  // The protocol lets a later report leave both out as null.
  const nameless = { name: null, rawInput: null };
  tell({
    sessionUpdate: "tool_call_update",
    toolCallId: "own",
    status: "completed",
    ...nameless,
  });
  const content = { type: "text", text: "Filled" };
  tell({ sessionUpdate: "agent_message_chunk", messageId: "m", content });
}

/** One session of an agent that speaks the Agent Client Protocol. */
async function agent() {
  if (args[0] === "whoami") {
    print(signedOut ? { account: null } : { accountType: "Sample" });
    return;
  }
  if (tool === "kiro" && args.includes("--agent")) {
    process.stderr.write("--agent is not supported with --agent-engine=v3");
    process.exit(2);
  }
  writeFileSync(join(folder, "pid"), String(process.pid));
  writeFileSync(join(folder, "env"), JSON.stringify(process.env));
  const steered = steeredAgent(folder);
  const asking = askingAgent(folder);
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params, result } = JSON.parse(line);
    if (method === undefined) {
      asking?.heard(result);
      continue;
    }
    appendFileSync(join(folder, "asked"), JSON.stringify({ method, params }) + "\n");
    const answer = (given: object) => print({ jsonrpc: "2.0", id, result: given });
    if (method === "initialize")
      answer({ ...HELLO, ...(steered ? { agentInfo: { name: tool, ...steered.info } } : {}) });
    if (method === "session/new" && signedOut)
      print({ jsonrpc: "2.0", id, error: { code: -32000, message: "Sign in first" } });
    else if (method === "session/new") answer({ sessionId: "s", configOptions: options() });
    if (method === "session/set_config_option") {
      if (params.value !== "stuck" && !existsSync(join(folder, "keeps-" + params.configId)))
        chosen.set(params.configId, params.value);
      answer({ configOptions: options() });
    }
    if (method === "session/set_mode" && existsSync(join(folder, "no-mode")))
      print({ jsonrpc: "2.0", id, error: { code: -32602, message: "No such mode" } });
    else if (method === "session/set_mode") answer({});
    if (method === "session/close" && existsSync(join(folder, "stuck-close")))
      print({ jsonrpc: "2.0", id, error: { code: -32603, message: "Not closed" } });
    else if (method === "session/close") answer({});
    if (steered?.takes(id, method)) continue;
    if (method !== "session/prompt") continue;
    if (existsSync(join(folder, "limited"))) {
      const data = { details: "Usage limit reached. Resets at 2027-01-15T10:00:00+02:00" };
      print({ jsonrpc: "2.0", id, error: { code: -32603, message: "Internal error", data } });
      continue;
    }
    reportsWork();
    const counted = existsSync(join(folder, "counted"));
    const usage = { inputTokens: 10, outputTokens: 20, cachedReadTokens: 30, totalTokens: 60 };
    const used = tool === "grok" ? { _meta: { usage: GROK_USED } } : { usage };
    const end = () => answer({ stopReason: "end_turn", ...(counted ? used : {}) });
    if (asking) asking.asks(end);
    else end();
  }
}

if (args[0] === "--version") process.stdout.write("1.2.3\n");
else if (args.includes("login")) await signIn(folder, tool);
else if (args.includes("logout")) await signOut(folder, tool);
else if (tool === "claude") await claude();
else if (tool === "grok") await grok();
else await agent();
