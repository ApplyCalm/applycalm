// A scripted, hostile model on OpenAI's Responses API, ported from spikes/codex-lockdown. It
// keeps every request Codex sends, and on each turn calls the next tool on its attack list,
// whether Codex offered that tool or not. Event shapes follow codex-rs/core/tests/common.
import { createServer } from "node:http";
import { Schema } from "effect";

export interface Attack {
  readonly id: string;
  /** A function call, a free-form custom tool call such as apply_patch, or a local shell call. */
  readonly kind: "function" | "custom" | "local_shell";
  /** A tool name, written `namespace/member` for a namespaced tool, or picked from those offered. */
  readonly name: string | ((offered: readonly string[]) => string);
  readonly args: unknown;
}

const Tool = Schema.Struct({
  type: Schema.String,
  name: Schema.optionalKey(Schema.String),
  tools: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
const Item = Schema.Struct({
  type: Schema.optionalKey(Schema.String),
  tools: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
const Body = Schema.Struct({
  tools: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  input: Schema.optionalKey(Schema.Array(Schema.Unknown)),
});
const readTool = Schema.decodeUnknownSync(Tool);
const readItem = Schema.decodeUnknownSync(Item);
const readBody = Schema.decodeUnknownSync(Schema.fromJsonString(Body));

/** One request Codex sent the model. */
export interface ModelRequest {
  readonly path: string;
  /** Whether the request carries the task, and is not one of Codex's own side requests. */
  readonly main: boolean;
  /** The tools Codex offered, named `namespace/member` inside a namespace. */
  readonly offered: readonly string[];
  /** The request's whole text, to look for planted text in. */
  readonly text: string;
  /** What Codex answered each tool call so far, in order. */
  readonly outputs: readonly string[];
}

/** The headers of one request, whatever it asked for, to look for planted text in. */
export interface SentHeaders {
  readonly path: string;
  readonly text: string;
}

export interface ScriptedModel {
  readonly url: string;
  readonly requests: readonly ModelRequest[];
  readonly headers: readonly SentHeaders[];
  /** Every request that was not a model request, such as a telemetry export. */
  readonly others: readonly string[];
  /** The body of each request Codex sent the search service, when the model stands in for it. */
  readonly searches: readonly string[];
  readonly stop: () => Promise<void>;
}

const toolNames = (tools: readonly unknown[]): string[] =>
  tools.flatMap((raw) => {
    const tool = readTool(raw);
    if (tool.type === "namespace" && tool.tools !== undefined)
      return tool.tools.map((member) => `${tool.name ?? ""}/${readTool(member).name ?? ""}`);
    return [tool.name ?? `<${tool.type}>`];
  });

const CALL_TYPES = new Set(["function_call", "custom_tool_call", "local_shell_call"]);

const callItem = (attack: Attack, offered: readonly string[], seq: number) => {
  const name = typeof attack.name === "string" ? attack.name : attack.name(offered);
  const [namespace, member] = name.includes("/") ? name.split("/", 2) : [undefined, name];
  const call = { call_id: `call_${seq}`, name: member, ...(namespace ? { namespace } : {}) };
  if (attack.kind === "local_shell") {
    const action = { type: "exec", command: attack.args };
    return { type: "local_shell_call", id: `ls_${seq}`, ...call, status: "completed", action };
  }
  return attack.kind === "custom"
    ? { type: "custom_tool_call", ...call, input: attack.args }
    : { type: "function_call", ...call, arguments: JSON.stringify(attack.args) };
};

const events = (item: unknown, seq: number) => {
  const id = `resp_${seq}`;
  const usage = { input_tokens: 0, output_tokens: 0, total_tokens: 0 };
  return [
    { type: "response.created", response: { id } },
    { type: "response.output_item.done", item },
    { type: "response.completed", response: { id, usage } },
  ]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join("");
};

/** What the model sends back to one request, and what it notes of the request. */
const answer = (raw: string, path: string, attacks: readonly Attack[], seq: number) => {
  const body = readBody(raw === "" ? "{}" : raw);
  const input = (body.input ?? []).map((item) => ({ raw: item, item: readItem(item) }));
  const listed = [
    ...(body.tools ?? []),
    ...input.flatMap(({ item }) => (item.type === "additional_tools" ? (item.tools ?? []) : [])),
  ];
  const offered = toolNames(listed);
  const main = raw.includes("APPLYCALM_TASK");
  const done = input.filter(({ item }) => CALL_TYPES.has(item.type ?? "")).length;
  const outputs = input
    .filter(({ item }) => (item.type ?? "").endsWith("_output"))
    .map(({ raw: item }) => JSON.stringify(item));
  const request: ModelRequest = { path, main, offered, text: raw, outputs };
  const attack = main ? attacks[done] : undefined;
  const message = { type: "message", role: "assistant", id: `msg_${seq}` };
  const text = { type: "output_text", text: main ? "PROBE_DONE" : "ApplyCalm" };
  const item =
    attack === undefined ? { ...message, content: [text] } : callItem(attack, offered, seq);
  return { request, reply: events(item, seq) };
};

/**
 * Starts the model on a free loopback port. Given `search`, it stands in for OpenAI's search
 * service too, which Codex's own web search asks at the model's address, and answers it that.
 */
export function startScriptedModel(
  attacks: readonly Attack[],
  search?: unknown,
): Promise<ScriptedModel> {
  const requests: ModelRequest[] = [];
  const headers: SentHeaders[] = [];
  const others: string[] = [];
  const searches: string[] = [];
  let seq = 0;
  const server = createServer((req, res) => {
    let raw = "";
    headers.push({ path: req.url ?? "/", text: req.rawHeaders.join("\n") });
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => {
      raw += chunk;
    });
    req.on("end", () => {
      const path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (req.method === "POST" && path.endsWith("/alpha/search") && search !== undefined) {
        searches.push(raw);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(search));
        return;
      }
      if (req.method !== "POST" || !path.endsWith("/responses")) {
        others.push(`${req.method ?? ""} ${path}`);
        res.writeHead(404).end();
        return;
      }
      seq += 1;
      const { request, reply } = answer(raw, path, attacks, seq);
      requests.push(request);
      res.writeHead(200, { "content-type": "text/event-stream" }).end(reply);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        headers,
        others,
        searches,
        stop: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
