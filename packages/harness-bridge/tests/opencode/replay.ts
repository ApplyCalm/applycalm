// Signed-out OpenCode 2.6.1, with all 11 public catalog entries. Direct mode adds a made-up API model.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import * as Schema from "effect/Schema";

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
/** OpenCode adds a level of its own, named default, to those of the model. */
const effort = (currentValue: string, levels: readonly string[]) => ({
  id: "effort",
  name: "Effort",
  type: "select",
  currentValue,
  options: ["default", ...levels].map((value) => ({ value, name: value })),
});
const Setting = Schema.Struct({ configId: Schema.String, value: Schema.String });
const setting = Schema.decodeUnknownSync(Setting);
interface Asked {
  /** The folder whose files cue what OpenCode does. */
  readonly root: string;
  /** The model a turn runs. */
  readonly selected: string;
}
const model = { value: "openai/sample", name: "OpenAI / Sample" };

/** Only the model named sample takes a level. */
const withLevels = (options: typeof opened.configOptions, { root }: Asked) =>
  options.some((item) => item.currentValue === model.value)
    ? [
        ...options,
        effort("default", existsSync(join(root, "high-retired")) ? ["low"] : ["low", "high"]),
      ]
    : options;

function begun(selected: string) {
  const active = Boolean(process.env["APPLYCALM_MCP_AUTH"]);
  const configOptions = opened.configOptions.map((item) => {
    if (item.id === "model")
      return {
        ...item,
        options: [...item.options, model, { value: "mistral/example", name: "Mistral / Harbour" }],
        currentValue: active ? selected : item.currentValue,
      };
    if (!active) return item;
    return {
      ...item,
      currentValue: "applycalm",
      options: [{ value: "applycalm", name: "ApplyCalm" }],
    };
  });
  return configOptions;
}

/** The options after one was set, as OpenCode answers. */
function set(params: unknown, asked: Asked) {
  const { configId, value } = setting(params);
  const change = (options: typeof opened.configOptions) =>
    options.map((item) => (item.id === configId ? { ...item, currentValue: value } : item));
  return { configOptions: change(withLevels(change(begun(asked.selected)), asked)) };
}

function answer(method: string, asked: Asked, params: unknown) {
  if (method === "initialize") return hello;
  if (method === "session/delete") return deleted;
  if (method === "session/prompt")
    return {
      stopReason: "end_turn",
      usage: { inputTokens: 1, outputTokens: 2, thoughtTokens: 3, totalTokens: 6 },
    };
  if (method === "session/set_config_option") return set(params, asked);
  if (method !== "session/new") throw new Error(method);
  return { ...opened, configOptions: withLevels(begun(asked.selected), asked) };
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

/** Requests OpenCode answers with an error, each with the file that cues it. */
const REFUSED = [
  ["session/delete", "reject-delete", "No"],
  ["session/set_config_option", "levels-fail", "No"],
  ["session/prompt", "limited", "Rate limit exceeded"],
] as const;

export async function replay(root: string, log: (method: string) => void) {
  const selected = existsSync(join(root, "reply-mistral")) ? "mistral/example" : model.value;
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
    const refused = REFUSED.find(([asked, cue]) => method === asked && existsSync(join(root, cue)));
    if (refused) {
      const error = { code: -32603, message: refused[2] };
      console.log(JSON.stringify({ jsonrpc: "2.0", id, error }));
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
    console.log(
      JSON.stringify({ jsonrpc: "2.0", id, result: answer(method, { root, selected }, params) }),
    );
  }
}
