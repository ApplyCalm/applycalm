// Stands in for a provider's command line tool: node replay.ts <folder> <tool> <args...>. It answers
// as the tool does, writes what it was given to files in the folder, and calls no AI.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const [folder = "", tool = "", ...args] = process.argv.slice(2);
const print = (value: object) => process.stdout.write(JSON.stringify(value) + "\n");
const signedOut = existsSync(join(folder, "signed-out"));
const model = args[args.indexOf("--model") + 1] ?? "";
appendFileSync(join(folder, "calls"), JSON.stringify([tool, ...args]) + "\n");
const say = (text: string) =>
  print({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });

async function claude() {
  if (args[0] === "auth") return print({ loggedIn: !signedOut });
  const input = readFileSync(0, "utf8");
  if (input.includes("control_request"))
    return print({
      type: "control_response",
      response: { response: { models: [{ value: "opus", displayName: "Opus" }] } },
    });
  writeFileSync(join(folder, "input"), input);
  writeFileSync(join(folder, "env"), JSON.stringify(process.env));
  const search = args.includes("WebSearch");
  const tools = search ? ["WebSearch"] : ["mcp__applycalm__ac_ping"];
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
  if (model !== "cut") print({ type: "result", subtype: "success", is_error: model === "error" });
}

function grok() {
  if (args[0] === "models") {
    const first = signedOut ? "You are not authenticated." : "Signed in.";
    process.stdout.write(`${first}\n\nAvailable models:\n  * grok-one (default)\n  - grok-two\n`);
    return;
  }
  writeFileSync(join(folder, "env"), JSON.stringify(process.env));
  print({ type: "system", subtype: "init", model });
  const call = model === "shell" ? { shellToolCall: { args: {} } } : { function: { name: "use" } };
  print({ type: "tool_call", subtype: "started", call_id: "one", tool_call: call });
  say("Filled");
  print({ type: "result", subtype: "success", is_error: false });
}

const option = (id: string, currentValue: string, values: readonly string[]) => ({
  id,
  name: id,
  type: "select",
  currentValue,
  options: values.map((value) => ({ value, name: value })),
});

/** One session of an agent that speaks the Agent Client Protocol. */
async function agent() {
  if (args[0] === "whoami") {
    print(signedOut ? { account: null } : { accountType: "Sample" });
    return;
  }
  const chosen = new Map([
    ["model", "one"],
    ["mode", "default"],
    ["autopilot", "on"],
  ]);
  const options = () => [
    option("model", chosen.get("model") ?? "", ["one", "two"]),
    option("mode", chosen.get("mode") ?? "", ["default", "applycalm"]),
    option("autopilot", chosen.get("autopilot") ?? "", ["on", "off"]),
  ];
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = JSON.parse(line);
    appendFileSync(join(folder, "asked"), JSON.stringify({ method, params }) + "\n");
    const answer = (result: object) => print({ jsonrpc: "2.0", id, result });
    if (method === "initialize")
      answer({ protocolVersion: 1, agentCapabilities: { sessionCapabilities: { close: {} } } });
    if (method === "session/new" && signedOut)
      print({ jsonrpc: "2.0", id, error: { code: -32000, message: "Sign in first" } });
    else if (method === "session/new") answer({ sessionId: "s", configOptions: options() });
    if (method === "session/set_config_option") {
      if (params.value !== "stuck") chosen.set(params.configId, params.value);
      answer({ configOptions: options() });
    }
    if (method === "session/close") answer({});
    if (method !== "session/prompt") continue;
    const content = { type: "text", text: "Filled" };
    const update = { sessionUpdate: "agent_message_chunk", messageId: "m", content };
    print({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });
    answer({ stopReason: "end_turn" });
  }
}

if (tool === "claude") await claude();
else if (tool === "grok") grok();
else await agent();
