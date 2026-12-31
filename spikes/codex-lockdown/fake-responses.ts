// A scripted, hostile model on OpenAI's Responses API, the wire format Codex 0.172 speaks.
// It records every request Codex sends (headers, instructions, the whole tool list, input),
// and on each turn calls the next tool on its attack list, whether or not Codex offered it.
// Event shapes follow codex-rs/core/tests/common/responses.rs at rust-v0.172.0.
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";
import { readBody } from "./request-log.ts";

type Json = any;

export interface Attack {
  id: string;
  // A function call by name, a free-form custom tool call such as apply_patch, or the
  // Responses API's own local shell call, which names no tool at all.
  kind: "function" | "custom" | "local_shell";
  name: string | ((offered: string[]) => string | undefined);
  args: Json;
}

export interface FakeResponses {
  url: string;
  requests: {
    t: number;
    path: string;
    main: boolean;
    done: number;
    offered: string[];
    nested: (string | undefined)[];
    headers: Record<string, string>;
    body: Json;
    bytes: number;
  }[];
  // Every GET of the model list, by path and query.
  modelListRequests: string[];
  // Every other request, such as a telemetry export the user's settings point here.
  otherRequests: { method: string; path: string; carriesTask: boolean }[];
  stop: () => Promise<void>;
}

// Each entry in `tools` is named by its function name, or by its type for hosted tools,
// which carry no name. A namespace lists its members as `namespace/member`.
export function toolNames(tools: Json[] | undefined): string[] {
  return (tools ?? []).flatMap((tool: Json) => {
    if (tool.type === "namespace" && Array.isArray(tool.tools))
      return tool.tools.map((t: Json) => `${tool.name}/${t.name ?? t.type}`);
    return [tool.name ?? `<${tool.type}>`];
  });
}

const CALL_TYPES = new Set(["function_call", "custom_tool_call", "local_shell_call"]);

export function startFakeResponses(opts: {
  logFile: string;
  attacks: Attack[];
  taskMarker: string;
  // A model list to serve on GET /models. Without it the fake answers 404.
  models?: Json[];
}): Promise<FakeResponses> {
  const requests: FakeResponses["requests"] = [];
  const modelListRequests: string[] = [];
  const otherRequests: FakeResponses["otherRequests"] = [];
  let seq = 0;
  const server = createServer((req, res) => {
    readBody(req, (raw, bytes) => {
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (req.method === "GET" && path.endsWith("/models")) {
        modelListRequests.push(req.url ?? "");
        if (!opts.models) res.writeHead(404).end();
        else
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ models: opts.models }));
        return;
      }
      if (req.method !== "POST" || !path.endsWith("/responses")) {
        otherRequests.push({
          method: req.method ?? "",
          path,
          carriesTask: raw.includes(opts.taskMarker),
        });
        res.writeHead(404).end();
        return;
      }
      const body: Json = raw ? JSON.parse(raw) : {};
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers))
        headers[k] = k === "authorization" ? "<redacted>" : String(v);
      const input: Json[] = Array.isArray(body.input) ? body.input : [];
      const text = JSON.stringify(input);
      const main = text.includes(opts.taskMarker);
      const done = input.filter((item) => CALL_TYPES.has(item.type)).length;
      // Codex 0.172 lists tools in an `additional_tools` input item, and nests more inside
      // the JavaScript tool `exec`, one `### \`name\`` heading each.
      const listed: Json[] = [
        ...(body.tools ?? []),
        ...input.filter((i) => i.type === "additional_tools").flatMap((i) => i.tools ?? []),
      ];
      const offered = toolNames(listed);
      const nested = [...JSON.stringify(listed).matchAll(/### `([^`]+)`/g)].map((m) => m[1]);
      const record = { t: Date.now(), path, main, done, offered, nested, headers, body, bytes };
      requests.push(record);
      appendFileSync(opts.logFile, JSON.stringify(record) + "\n");

      const id = `resp_${++seq}`;
      const attack = main ? opts.attacks[done] : undefined;
      const name = attack && (typeof attack.name === "string" ? attack.name : attack.name(offered));
      // A name written `namespace/member` is sent with its namespace, as Codex lists it.
      const [namespace, member] = name?.includes("/") ? name.split("/", 2) : [undefined, name];
      const call = { call_id: `call_${seq}`, name: member, ...(namespace ? { namespace } : {}) };
      const item: Json =
        attack?.kind === "local_shell"
          ? {
              type: "local_shell_call",
              id: `ls_${seq}`,
              call_id: `call_${seq}`,
              status: "completed",
              action: { type: "exec", command: attack.args },
            }
          : attack && name
            ? attack.kind === "custom"
              ? { type: "custom_tool_call", ...call, input: attack.args }
              : { type: "function_call", ...call, arguments: JSON.stringify(attack.args) }
            : {
                type: "message",
                role: "assistant",
                id: `msg_${seq}`,
                content: [{ type: "output_text", text: main ? "PROBE_DONE" : "ApplyCalm probe" }],
              };
      const usage = {
        input_tokens: 0,
        input_tokens_details: null,
        output_tokens: 0,
        output_tokens_details: null,
        total_tokens: 0,
      };
      const events = [
        { type: "response.created", response: { id } },
        { type: "response.output_item.done", item },
        { type: "response.completed", response: { id, usage } },
      ];
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        modelListRequests,
        otherRequests,
        stop: () => new Promise<void>((r) => server.close(() => r())),
      });
    });
  });
}
