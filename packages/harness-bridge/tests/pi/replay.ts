// Pi RPC, with two replies and an approval request in between. As "own" it has the person's own setup:
// it asks once before the task too, and keeps its conversation short by itself.
import { spawn } from "node:child_process";
import { join } from "node:path";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import * as Schema from "effect/Schema";

const request = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.String,
      id: Schema.String,
      message: Schema.optionalKey(Schema.String),
      cancelled: Schema.optionalKey(Schema.Boolean),
      value: Schema.optionalKey(Schema.String),
      level: Schema.optionalKey(Schema.String),
      streamingBehavior: Schema.optionalKey(Schema.String),
    }),
  ),
);
const scenario = process.argv[2];
const answer = (value: object) => console.log(JSON.stringify(value));
const model = { provider: "sample", id: "scripted", name: "Scripted" };

const begins = (role: string) => answer({ type: "message_start", message: { role } });

function reply(text: string, stopReason: string) {
  const content = [{ type: "text", text }];
  const errorMessage = scenario === "limit" ? "429 You exceeded your current quota." : "Failed";
  const failed = stopReason === "error" ? { errorMessage } : {};
  const counts = { input: 1, output: 2, cacheRead: 3, cacheWrite: 4, cost: { total: 0.25 } };
  const counted = scenario === "counted" ? { model: "scripted", usage: counts } : {};
  const message = { role: "assistant", content, stopReason, ...counted, ...failed };
  answer({ type: "message_end", message });
}

if (scenario === "catalog" && process.argv[3] === "--version") {
  if (existsSync(process.argv[1] + ".count")) appendFileSync(process.argv[1] + ".versions", "v");
  console.log("1.10.0");
  process.exit(0);
}
let thinkingLevel = scenario === "own" ? "high" : "low";
const start = process.env["APPLYCALM_START"];
const readStart = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ ready: Schema.String })),
);
const ready = start === undefined ? "ready" : readStart(readFileSync(start, "utf8")).ready;
if (scenario !== "missing") writeFileSync(ready, "");
const asks = (id: string) => answer({ type: "extension_ui_request", id, method: "confirm" });
if (scenario === "own") asks("early");
for await (const line of createInterface({ input: process.stdin })) {
  const { type, id, message, cancelled, value, level, streamingBehavior } = request(line);
  appendFileSync("calls", type + "\n");
  const response = { type: "response", command: type, id, success: true };
  if (type === "get_available_models") {
    assert.ok(process.env["OPENAI_API_KEY"] === "offline-catalog");
    if (existsSync(process.argv[1] + ".stall")) {
      writeFileSync(process.argv[1] + ".waiting", "");
      continue;
    }
    const models = [
      {
        ...model,
        provider: "openai",
        id: "sample",
        name: existsSync(process.argv[1] + ".invalid") ? "Invalid\nname" : model.name,
        reasoning: !existsSync(process.argv[1] + ".retired"),
        thinkingLevelMap: { minimal: null, xhigh: "xhigh" },
      },
      {
        ...model,
        provider: "mistral",
        id: "plain",
        name: existsSync(process.argv[1] + ".retired") ? "Bad\nname" : "Plain",
      },
      { ...model, provider: "other" },
    ];
    const available = existsSync(process.argv[1] + ".omit-plain")
      ? models.filter((item) => item.id !== "plain")
      : models;
    answer({ ...response, data: { models: available } });
    continue;
  }
  if (type === "get_state") {
    const data = {
      model: { ...model, input: ["text"], reasoning: true },
      autoCompactionEnabled: scenario === "own" || scenario === "compacts",
      thinkingLevel,
    };
    answer({ ...response, data });
  } else if (type === "set_thinking_level") {
    assert.equal(level, "high");
    if (scenario !== "clamped") thinkingLevel = level;
    answer(response);
  } else if (type === "prompt" && streamingBehavior === "steer") {
    assert.equal(message, "I can start in March.");
    const disposition = scenario === "steer-handled" ? "handled" : "queued";
    answer({ ...response, success: scenario !== "steer-refused", data: { disposition } });
    if (scenario === "steer") begins("user");
    reply("Finished", "stop");
    answer({ type: "agent_settled", aborted: false });
  } else if (type === "prompt") {
    assert.equal(message, "ApplyCalm task:\n/mcp");
    if (scenario === "refused") {
      answer({ ...response, success: false });
      continue;
    }
    if (scenario === "early" || scenario === "late") reply("Early", "toolUse");
    // Pi takes the task only as it is told to stop, as one whose answer crossed the stop does.
    if (scenario === "late") continue;
    answer({ ...response, data: { disposition: "started" } });
    if (scenario?.startsWith("steer")) {
      begins("user");
      begins("assistant");
      continue;
    }
    answer({ type: "message_end", message: { role: "user", content: "Sample" } });
    reply("First\u2028line\u2029second", "toolUse");
    if (scenario === "own") answer({ type: "tool_execution_end", toolCallId: "one/1" });
    asks("permission");
  } else if (type === "extension_ui_response" && id === "early") {
    assert.equal(cancelled, true);
  } else if (type === "extension_ui_response") {
    assert.equal(id, "permission");
    assert.equal(scenario === "own" ? value === "yes" : cancelled, true);
    answer({ type: "agent_end" });
    reply(
      "Finished",
      scenario === "failure" || scenario === "limit"
        ? "error"
        : scenario === "aborted"
          ? "aborted"
          : "stop",
    );
    if (scenario === "pipe" || scenario === "crash" || scenario === "unheld") {
      // In the unheld case the test provides no pipe, so the child exits before it can reply.
      const child = spawn(process.execPath, [join(import.meta.dirname, "pipe.ts")], {
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      });
      await new Promise<void>((done, fail) => {
        child.once("message", () => done());
        child.once("exit", () => fail(new Error("The program that holds the pipes did not start")));
      });
      appendFileSync("calls", "pipes held\n");
      child.disconnect();
      child.unref();
    }
    if (scenario === "crash") process.exit(1);
    answer({ type: "agent_settled", aborted: false });
  } else if (scenario === "late" && type === "abort") {
    answer({ ...response, command: "prompt", id: "prompt", data: { disposition: "started" } });
    answer({ type: "agent_settled", aborted: true });
  } else if (scenario === "own" && type === "abort") {
    answer({ type: "agent_settled", aborted: true });
  } else if (
    (scenario === "steer-unread" || scenario === "own") &&
    (type === "clear_queue" || type === "abort")
  ) {
    // Pi clears the words it never read as it is told to, and exits as its input closes.
    continue;
  } else if (scenario !== "refused" && !(scenario === "late" && type === "clear_queue"))
    throw new Error("Unexpected RPC command");
}
