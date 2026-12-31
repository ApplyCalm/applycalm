// The part of the stand-in agents that asks before a call, as Antigravity and Kiro do. The file
// "permits" lists what they tell and ask in a turn, and "answers" keeps what they hear.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

interface Asked {
  /** What the agent tells of the call before it asks. */
  readonly update?: object;
  readonly request: object;
  /** The agent's own request, where it is not the protocol's for a permission. */
  readonly method?: string;
}

const print = (value: object) => process.stdout.write(JSON.stringify(value) + "\n");

/** What an agent asks in its turn, one after the other, when the folder says so. */
export function askingAgent(folder: string) {
  const file = join(folder, "permits");
  if (!existsSync(file)) return undefined;
  const left: Asked[] = JSON.parse(readFileSync(file, "utf8"));
  let ends: (() => void) | undefined;
  const next = () => {
    const asked = left.shift();
    if (asked === undefined) return ends?.();
    const update = { sessionUpdate: "tool_call", ...asked.update };
    if (asked.update)
      print({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update } });
    const params = { sessionId: "s", ...asked.request };
    const { method = "session/request_permission" } = asked;
    print({ jsonrpc: "2.0", id: "ask", method, params });
  };
  return {
    /** Asks for each, and then ends the turn as `end` does. */
    asks(end: () => void) {
      ends = end;
      next();
    },
    /** Hears an answer to one of its own requests. */
    heard(result: object) {
      appendFileSync(join(folder, "answers"), JSON.stringify(result) + "\n");
      next();
    },
  };
}
