// Signed-out OpenCode 2.6.1, with all 11 public catalog entries. Direct mode adds a made-up API model.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Schema } from "effect";

const Option = Schema.Struct({ value: Schema.String, name: Schema.String });
const parse = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Tuple([
      Schema.Unknown,
      Schema.Struct({
        sessionId: Schema.String,
        configOptions: Schema.Array(
          Schema.Struct({
            id: Schema.String,
            name: Schema.String,
            type: Schema.String,
            currentValue: Schema.String,
            options: Schema.Array(Option),
          }),
        ),
      }),
      Schema.Unknown,
    ]),
  ),
);
const [hello, opened, deleted] = parse(
  readFileSync(join(import.meta.dirname, "../fixtures/opencode/2.6.1.json"), "utf8"),
);
const request = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optionalKey(Schema.Union([Schema.String, Schema.Number])),
      method: Schema.optionalKey(Schema.String),
      params: Schema.optionalKey(Schema.Unknown),
      result: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
const root = process.argv[2] ?? "";
const log = (method: string) => appendFileSync(join(root, "calls"), method + "\n");
const model = { value: "openai/sample", name: "OpenAI / Sample" };
const direct = { id: "openai", connections: [{ type: "credential", method: "key" }] };

function answer(method: string) {
  if (method === "initialize") return hello;
  if (method === "session/delete") return deleted;
  if (method === "session/prompt") return { stopReason: "end_turn" };
  if (method !== "session/new") throw new Error(method);
  const active = Boolean(process.env["APPLYCALM_MCP_AUTH"]);
  const configOptions = opened.configOptions.map((item) => {
    if (item.id === "model")
      return {
        ...item,
        options: [...item.options, model],
        currentValue: active ? model.value : item.currentValue,
      };
    if (!active) return item;
    return {
      ...item,
      currentValue: "applycalm",
      options: [{ value: "applycalm", name: "ApplyCalm" }],
    };
  });
  return { ...opened, configOptions };
}

function speak(messageId: string, text: string) {
  const update = {
    sessionUpdate: "agent_message_chunk",
    content: { type: "text", text },
    messageId,
  };
  console.log(
    JSON.stringify({
      jsonrpc: "2.0",
      method: "session/update",
      params: { sessionId: opened.sessionId, update },
    }),
  );
}

if (process.argv[3] === "auth") {
  log("auth");
  console.log(JSON.stringify(existsSync(join(root, "connected")) ? [direct] : []));
} else if (process.argv[3] === "acp") {
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params, result } = request(line);
    if (id === "approval") {
      assert.deepEqual(result, { outcome: { outcome: "cancelled" } });
      log("denied");
      continue;
    }
    assert.ok(method);
    log(method);
    if (method === "initialize" && existsSync(join(root, "stall"))) continue;
    if (method === "initialize")
      assert.ok(
        Schema.is(
          Schema.Struct({
            clientCapabilities: Schema.Struct({
              terminal: Schema.Literal(false),
              fs: Schema.Struct({
                readTextFile: Schema.Literal(false),
                writeTextFile: Schema.Literal(false),
              }),
            }),
          }),
        )(params),
      );
    if (method === "session/delete" && existsSync(join(root, "reject-delete"))) {
      console.log(
        JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32603, message: "Delete failed" } }),
      );
      continue;
    }
    if (method === "session/prompt") {
      speak("space", "  ");
      speak("a", "First ");
      speak("a", "reply");
      speak("b", "Second reply");
    }
    if (method === "session/prompt" && existsSync(join(root, "wait"))) {
      console.log(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "approval",
          method: "session/request_permission",
          params: {
            sessionId: opened.sessionId,
            toolCall: { toolCallId: "one", title: "Sample" },
            options: [{ kind: "allow_once", name: "Allow", optionId: "yes" }],
          },
        }),
      );
      continue;
    }
    if (method === "$/cancel_request") continue;
    console.log(JSON.stringify({ jsonrpc: "2.0", id, result: answer(method) }));
  }
} else console.log("opencode v2.6.1");
