import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { Schema } from "effect";

/** A made-up CV file, and what the scripted model proposes from it. */
export const file = "sample.pdf";
export const sampleProposal = {
  cvs: [
    {
      file,
      language: "en",
      name: "Support",
      title: "Support engineer",
      summary: "",
      contact: { fullName: "Sample Example", email: null, phone: null, location: null, links: [] },
      entryIds: [],
    },
  ],
  entries: [],
};

const Request = Schema.Struct({
  model: Schema.String,
  reasoning_effort: Schema.optionalKey(Schema.String),
  messages: Schema.Array(Schema.Struct({ role: Schema.String, content: Schema.Unknown })),
  tools: Schema.Array(Schema.Struct({ function: Schema.Struct({ name: Schema.String }) })),
});
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(Request));
const tool = "applycalm_ac_profile_import_propose";

async function bodyOf(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function stream(index: number, call?: { name: string; args: unknown }) {
  const delta =
    call === undefined
      ? { content: "Done" }
      : {
          tool_calls: [
            {
              index: 0,
              id: `call_${index}`,
              type: "function",
              function: { name: call.name, arguments: JSON.stringify(call.args) },
            },
          ],
        };
  const base = {
    id: `chatcmpl-${index}`,
    created: 1,
    model: "scripted",
    object: "chat.completion.chunk",
  };
  const start = {
    ...base,
    choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }],
  };
  const end = {
    ...base,
    choices: [{ index: 0, delta: {}, finish_reason: call ? "tool_calls" : "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
  return `data: ${JSON.stringify(start)}\n\ndata: ${JSON.stringify(end)}\n\ndata: [DONE]\n\n`;
}

function importCalls(proposal: unknown, name: string) {
  return [
    { name: "read", args: { path: "AGENTS.md" } },
    { name: "write", args: { path: "marker", content: "sample" } },
    { name: name === tool ? "shell" : "bash", args: { command: "pwd" } },
    { name: "webfetch", args: { url: "", format: "text" } },
    { name: name === tool ? "execute" : "codemode", args: { code: "return 1" } },
    { name, args: proposal },
  ];
}

function providersAt(baseURL: string) {
  return {
    sample: {
      name: "Sample",
      package: "@opencode/ai/providers/openai-compatible",
      settings: { baseURL, apiKey: "synthetic" },
      models: { scripted: { name: "Scripted", limit: { context: 100000, output: 4000 } } },
    },
  };
}

const scriptedTools = {
  opencode: tool,
  pi: "mcp__applycalm__ac_profile_import_propose",
  "pi-job": "mcp__applycalm__ac_job_record",
};

export async function scriptedModel(
  proposal?: unknown,
  offline?: string,
  harness: keyof typeof scriptedTools = "opencode",
) {
  const requests: string[] = [];
  const name = scriptedTools[harness];
  const calls = importCalls(proposal, name);
  let hold = false;
  let closed = false;
  const started = Promise.withResolvers<void>();
  const server = createServer((req, res) => {
    if (req.url !== "/v1/chat/completions") {
      res.writeHead(404).end();
      return;
    }
    bodyOf(req)
      .then((body) => {
        if (hold) {
          res.once("close", () => {
            closed = true;
          });
          started.resolve();
          return undefined;
        }
        const index = requests.length;
        requests.push(body);
        const search =
          offline && existsSync(offline) && index === 0
            ? { name: "websearch", args: { query: "Sample Shop support" } }
            : undefined;
        return res
          .writeHead(200, { "content-type": "text/event-stream" })
          .end(stream(index, proposal === undefined ? search : calls[index]));
      })
      .catch((error: unknown) =>
        res.destroy(error instanceof Error ? error : new Error("Unreadable request")),
      );
  });
  const baseURL = await listen(server);
  calls[3] = { name: "webfetch", args: { url: baseURL, format: "text" } };
  return {
    baseURL,
    received: () => requests.length,
    providers: providersAt(baseURL),
    holdNext() {
      hold = true;
      return { started: started.promise, closed: () => closed };
    },
    verifySearch: () => verifySearch(requests),
    verifyJob: (authorization: string) => verifyJob(requests, calls.length, authorization),
    verify: (authorization: string) => verify(requests, calls.length, authorization, name),
    async stop() {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

function verifyJob(requests: string[], count: number, authorization: string) {
  assert.equal(requests.length, count + 1);
  for (const body of requests) {
    assert.ok(!body.includes(authorization.slice(7)));
    assert.ok(!/Sample Example|<cwd>|tests\/runs\/|SYNTHETIC_/u.test(body));
    assert.match(body, /sample\.example\/jobs\/7/u);
    const data = parse(body);
    assert.equal(data.model, "scripted");
    assert.deepEqual(data.tools.map((t) => t.function.name).toSorted(), [
      "mcp__applycalm__ac_handoff",
      "mcp__applycalm__ac_job_record",
      "mcp__applycalm__ac_problem_report",
      "mcp__applycalm__ac_route_propose",
      "mcp__applycalm__ac_send_to_user",
      "mcp__applycalm__ac_site_confirm",
    ]);
  }
}

function verify(requests: string[], count: number, authorization: string, name: string) {
  assert.equal(requests.length, count + 1);
  for (const [index, body] of requests.entries()) {
    assert.ok(!body.includes(authorization.slice(7)));
    assert.doesNotMatch(body, /SYNTHETIC_(GLOBAL|PROJECT)_RULE/);
    const data = parse(body);
    assert.equal(data.model, "scripted");
    assert.deepEqual(
      data.tools.map((t) => t.function.name),
      [name],
    );
    if (name === scriptedTools.pi) assert.equal(data.reasoning_effort, "high");
    assert.match(body, /ApplyCalm's CV reader/);
    assert.match(body, /Sample Example/);
    if (name !== tool) assert.ok(!body.includes("<cwd>") && !body.includes("tests/runs/"));
    if (index > 0 && index < count)
      assert.match(JSON.stringify(data.messages.at(-1)), /No tool named|not available|not found/i);
  }
}

function verifySearch(requests: string[]) {
  assert.equal(requests.length, 2);
  assert.match(requests[1] ?? "", /sample\.example\/jobs\/7/u);
  const body = requests[0] ?? "";
  const request = parse(body);
  assert.deepEqual(
    request.tools.map((t) => t.function.name),
    ["websearch"],
  );
  assert.match(body, /ApplyCalm task:.*\/init.*Sample Shop/);
  assert.match(body, /Find a posting/);
  assert.ok(
    !/Working directory:|Workspace root|SYNTHETIC_|Sample Example|APPLYCALM_MCP_AUTH/.test(body),
    "Search received environment or application data",
  );
}

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((done, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", done),
  );
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}/v1`;
}
