// The part of the stand-in tools that takes words while a turn works, as each tool does. A made-up
// scenario says what the tool does with them.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const print = (value: object) => process.stdout.write(JSON.stringify(value) + "\n");
const ended = { type: "result", subtype: "success", is_error: false };

const begins = (tools: readonly string[]) => {
  const mcp_servers = [{ name: "applycalm", status: "connected" }];
  print({ type: "system", subtype: "init", tools, mcp_servers });
};

/** Claude Code, which reads the words as one more line of its input. */
export async function steeredClaude(folder: string, scenario: string) {
  let first = true;
  for await (const line of createInterface({ input: process.stdin })) {
    appendFileSync(join(folder, "input"), line + "\n");
    if (first) {
      first = false;
      begins(["mcp__applycalm__ac_ping"]);
      continue;
    }
    const command_uuid = JSON.parse(line).uuid;
    const told = (state: string) => print({ type: "command_lifecycle", command_uuid, state });
    // Claude Code lists its tools again as it begins a reply of its own to the words.
    if (scenario === "steer-again") begins(["mcp__applycalm__ac_ping"]);
    if (scenario === "steer-unlocked") begins(["mcp__applycalm__ac_ping", "Bash"]);
    const cut = () => print({ ...ended, is_error: true, terminal_reason: "aborted_streaming" });
    if (scenario === "steer-cut" || scenario === "steer-cut-dropped") cut();
    if (scenario === "steer-read-cut") told("started");
    if (scenario === "steer-read-cut") cut();
    if (scenario === "steer-cut-dropped") told("cancelled");
    // Claude Code has nothing more to say here, and waits for its input to go on.
    if (scenario === "steer-read-cut" || scenario === "steer-cut-dropped") continue;
    if (scenario === "steer-refused") told("refused");
    if (["steer", "steer-cut", "steer-again"].includes(scenario)) told("started");
    print(ended);
    break;
  }
}

const tell = (update: object) =>
  print({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });
const says = (text: string) =>
  tell({ sessionUpdate: "agent_message_chunk", messageId: text, content: { type: "text", text } });
const used = () => tell({ sessionUpdate: "usage_update", used: 1, size: 2 });
const end = (id: number, stopReason = "end_turn") =>
  print({ jsonrpc: "2.0", id, result: { stopReason } });
const cancelled = (first: number, id: number) => {
  end(id, "cancelled");
  end(first);
};
/** The reply to the task itself comes after the words, which are then cancelled unread. */
const cancelledLate = (first: number, id: number) => {
  says("Working");
  used();
  cancelled(first, id);
};
/** Of two words sent at once, a reply has the first, and the second is cancelled unread. */
const oneOfTwo = (first: number, [id = 0, other]: readonly number[]) => {
  if (other === undefined) return;
  used();
  says("Read");
  used();
  end(id);
  cancelled(first, other);
};
const injected = () => {
  const kiro = { kind: "steering_injected", messageId: "steer-1" };
  tell({ sessionUpdate: "session_info_update", _meta: { kiro } });
};

/** What an agent of the Agent Client Protocol does in the scenario the folder names, if it does. */
export function steeredAgent(folder: string) {
  const file = join(folder, "steers");
  if (!existsSync(file)) return undefined;
  const [scenario, version] = readFileSync(file, "utf8").split(" ");
  let task: number | undefined;
  const words: number[] = [];
  const asPrompt = (first: number, id: number) => {
    used();
    end(first);
    says("Read");
    if (scenario === "lost") process.exit(1);
    used();
    if (scenario === "read-then-lost") process.exit(1);
    end(id);
  };
  const asSteer = (first: number, id: number) => {
    if (scenario === "refused")
      print({ jsonrpc: "2.0", id, error: { code: -32601, message: "Unknown" } });
    if (scenario === "early" || scenario === "late") injected();
    const took = () =>
      print({ jsonrpc: "2.0", id, result: { queued: true, messageId: "steer-1" } });
    if (!["refused", "late", "silent"].includes(scenario ?? "")) took();
    if (scenario === "read") injected();
    says("Done\n\n[STEERING steer-1: read]");
    end(first);
    if (scenario === "late") took();
  };
  return {
    info: { version },
    /** Whether the scenario answers the request, once a task is at work. */
    takes(id: number, method: string) {
      if (method === "session/prompt" && task === undefined) {
        task = id;
        // Words can come before the agent's first reply, once any line of it did.
        if (scenario === "cancelled-late") tell({ sessionUpdate: "session_info_update" });
        else says("Working");
      } else if (method === "session/prompt" && task !== undefined) {
        words.push(id);
        if (scenario === "one-of-two") oneOfTwo(task, words);
        else if (scenario === "cancelled-late") cancelledLate(task, id);
        else (scenario === "cancelled" ? cancelled : asPrompt)(task, id);
      } else if (method === "_session/steer" && task !== undefined) asSteer(task, id);
      else return false;
      return true;
    },
  };
}
