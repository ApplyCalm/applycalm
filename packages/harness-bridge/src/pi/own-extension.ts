// ApplyCalm's extension for Pi in a turn with the person's own setup (ARCHITECTURE §3.3, "User
// override"). Pi asks nothing by itself, so this asks before each step but a read, as T3 Code's
// extension does. Pi loads a copy of this file, so it imports nothing of ApplyCalm's. The owner reads
// every change to it line by line (rule 28).
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

/** The one answer that lets a step through. Any other is why it doesn't. */
export const YES = "yes";
export const NO = "The person did not allow this. Go on without it.";
const ONE_AT_A_TIME =
  "ApplyCalm asks the person about a change of a file by itself. Ask for this step again, after the steps before it.";

interface Tool {
  readonly name: string;
  readonly namespace?: { readonly name: string; readonly aliases?: readonly string[] };
  readonly sourceInfo?: { readonly source: string; readonly path: string };
}
interface Call {
  readonly toolName: string;
  readonly toolCallId: string;
  /** The call of the script that made this one. */
  readonly parentToolCallId?: string;
  input: unknown;
}
interface Context {
  readonly cwd: string;
  readonly signal?: AbortSignal;
  readonly ui: {
    input: (title: string, hint: string, until: object) => Promise<string | undefined>;
  };
}
interface Prompt {
  readonly systemPrompt: string;
  readonly systemPromptOptions?: {
    readonly forceSystemPrompt?: string | undefined;
    readonly sections?: Record<string, string>;
  };
}
interface Pi {
  getActiveTools: () => readonly string[];
  getAllTools: () => readonly Tool[];
  registerMcpServer: (name: string, config: object) => void;
  on(name: "before_agent_start", handler: (event: Prompt) => object | undefined): void;
  on(name: "before_provider_request" | "turn_start", handler: () => void): void;
  on(name: "session_shutdown", handler: (event: { reason: string }) => void): void;
  on(name: "tool_execution_end", handler: (event: { toolCallId: string }) => void): void;
  on(
    name: "tool_call",
    handler: (event: Call, ctx: Context) => Promise<{ block: true; reason: string } | undefined>,
  ): void;
}

/**
 * What ApplyCalm left for this run, by name. It comes in a file that goes as soon as it is read: Pi
 * reads any file without a card, and on Linux also the variables that a program started with.
 */
function given() {
  const file = process.env["APPLYCALM_START"] ?? "";
  delete process.env["APPLYCALM_START"];
  const text = readFileSync(file, "utf8");
  unlinkSync(file);
  const parts: unknown = JSON.parse(text);
  return (name: string): string => {
    const value: unknown = parts instanceof Object ? Reflect.get(parts, name) : undefined;
    if (typeof value !== "string" || value === "") throw new Error(`Missing ${name}`);
    return value;
  };
}

const READS = new Set(["read", "grep", "find", "ls", "tool_search"]);
const CHANGES = new Set(["write", "edit"]);

/** Whether a tool is the one Pi has by this name, as an extension can put its own in its place. */
function isPis({ name, sourceInfo: { source, path } = { source: "", path: "" } }: Tool) {
  const own = name.replaceAll("_", "-");
  return source === "builtin" && [`builtin:${own}`, `<builtin:${own}>`].includes(path);
}

/** Where a tool comes from: Pi itself, a server of the person's or an extension of theirs. */
function originOf(tool: Tool) {
  const { name, namespace, sourceInfo } = tool;
  if (isPis(tool)) return { from: "pi", tool: name };
  const isServers = /^<?builtin:mcp>?$/u.test(sourceInfo?.path ?? "");
  if (!isServers) return { from: "extension", tool: name, ...sourceInfo };
  if (!namespace || !name.startsWith(`${namespace.name}__`)) return { from: "pi", tool: name };
  const server = namespace.aliases?.[0] ?? namespace.name;
  return { from: "server", server, tool: name.slice(namespace.name.length + 2) };
}

/** Asks before each step that is no read and no tool of ApplyCalm's, which ask by themselves. */
function asksFirst(pi: Pi, mark: string, isOurs: (tool: string) => boolean) {
  // Pi asks about every step of a message before it takes the first, and takes them side by side. So
  // a file could be another by then than the card of its change showed, and a change asks alone.
  const allowed = new Map<string, { changes: boolean }>();
  pi.on("turn_start", () => allowed.clear());
  pi.on("tool_execution_end", ({ toolCallId }) => void allowed.delete(toolCallId));
  pi.on("tool_call", async (event, { cwd, signal, ui }) => {
    const { toolName: name, toolCallId: call, parentToolCallId: script, input } = event;
    const tool = pi.getAllTools().find((one) => one.name === name) ?? { name };
    if (isOurs(name) || (READS.has(name) && isPis(tool))) return undefined;
    const changes = CHANGES.has(name);
    if (script === undefined && allowed.values().some((one) => one.changes || changes))
      return { block: true, reason: ONE_AT_A_TIME };
    const home = homedir();
    const step = JSON.stringify({ ...originOf(tool), call, script, input, cwd, home });
    const said = await ui.input(mark, step, signal === undefined ? {} : { signal });
    if (said !== YES) return { block: true, reason: said ?? NO };
    if (script === undefined) allowed.set(call, { changes });
    // Pi runs its own copy, so what an extension of theirs makes of this one after the yes is void.
    event.input = structuredClone(input);
    return undefined;
  });
}

export default function ownSetup(pi: Pi) {
  const take = given();
  const [server, mark, instructions] = [take("name"), take("mark"), take("instructions")];
  const ready = take("ready");
  pi.registerMcpServer(server, {
    url: take("url"),
    headers: { Authorization: take("authorization") },
    timeout: Number(take("timeout")),
    exposure: "direct",
  });
  const ours = `mcp__${server.replaceAll("-", "_")}__ac_`;
  const isOurs = (tool: string) => tool.startsWith(ours);
  pi.on("before_agent_start", ({ systemPrompt, systemPromptOptions: parts }) => {
    if (parts?.sections === undefined || parts.forceSystemPrompt !== undefined)
      return { systemPrompt: `${systemPrompt}\n\n${instructions}` };
    // A whole prompt would leave out what Pi adds later about the person's servers and scripts.
    parts.sections["applycalm"] = instructions;
    return undefined;
  });
  asksFirst(pi, mark, isOurs);
  // Pi goes on after an extension failed, and after a reload, where this one would not ask again.
  pi.on("before_provider_request", () => {
    if (!pi.getActiveTools().some(isOurs)) process.exit(1);
  });
  pi.on("session_shutdown", ({ reason }) => {
    if (reason !== "quit") process.exit(1);
  });
  writeFileSync(ready, "", { mode: 0o600 });
}
