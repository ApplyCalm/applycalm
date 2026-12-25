#!/usr/bin/env bun
// Stand-in Codex executable for harness.test.ts: logs spawns and serves JSON-RPC turns.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const logFile = process.env["APPLYCALM_SPAWN_LOG"];
if (logFile !== undefined && logFile !== "") {
  appendFileSync(logFile, `${JSON.stringify(args)}\n`);
}
if (args[0] === "--version") {
  console.log("codex-cli 0.177.0");
  process.exit(0);
}
if (args[0] === "debug" && args[1] === "models") {
  console.log(
    JSON.stringify({
      models: [{ slug: "gpt-6.2-sol", input_modalities: ["text", "image"] }],
    }),
  );
  process.exit(0);
}

const accountType = process.env["APPLYCALM_ACCOUNT_TYPE"] ?? "chatgpt";
let accountReads = 0;
const signedOut = process.env["APPLYCALM_SIGNED_OUT"] === "1";
const send = (message: unknown) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

function emitTurn(id: unknown) {
  send({ id, result: { turn: { id: "turn-1" } } });
  send({
    method: "item/started",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      item: { type: "agentMessage", id: "msg-1", text: "", phase: "final_answer" },
    },
  });
  send({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", turnId: "turn-1", itemId: "msg-1", delta: "Hi " },
  });
  send({
    method: "item/agentMessage/delta",
    params: { threadId: "thread-1", turnId: "turn-1", itemId: "msg-1", delta: "there." },
  });
  send({
    method: "item/completed",
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      item: { type: "agentMessage", id: "msg-1", text: "Hi there.", phase: "final_answer" },
    },
  });
  const total = { totalTokens: 60, inputTokens: 40, cachedInputTokens: 30, outputTokens: 20 };
  send({
    method: "thread/tokenUsage/updated",
    params: { threadId: "thread-1", turnId: "turn-1", tokenUsage: { total } },
  });
  send({
    method: "turn/completed",
    params: { threadId: "thread-1", turn: { id: "turn-1", status: "completed" } },
  });
}

// With this file named, a turn asks to run a command first, and ends once the answer is in the file.
const askLog = process.env["APPLYCALM_ASK_LOG"];
let endTurn = () => {};

function askFirst(id: unknown) {
  endTurn = () => emitTurn(id);
  send({
    id: "ask-1",
    method: "item/commandExecution/requestApproval",
    params: {
      kind: "command",
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      startedAtMs: 1,
      environmentId: null,
      command: "npm test",
      cwd: "/stand-in/project",
    },
  });
}

function handleRequest(method: unknown, id: unknown) {
  if (method === "initialize") {
    send({
      id,
      result: {
        codexHome: "/stand-in/home/.codex",
        platformFamily: "unix",
        platformOs: "macos",
        userAgent: "codex/0.177.0",
      },
    });
    return;
  }
  if (method === "account/read") {
    accountReads += 1;
    if (accountReads > 1 && process.env["APPLYCALM_ONE_ACCOUNT_READ"] === "1") {
      send({ id, error: { code: -1, message: "The account was read already." } });
      return;
    }
    send({
      id,
      result: { account: signedOut ? null : { type: accountType }, requiresOpenaiAuth: true },
    });
    return;
  }
  if (method === "config/read") {
    const raw = process.env["APPLYCALM_CONFIG_JSON"];
    const config: unknown =
      raw !== undefined && raw !== "" ? JSON.parse(raw) : { model: "gpt-6.2-sol" };
    send({ id, result: { config } });
    return;
  }
  if (method === "skills/list") {
    send({ id, result: { data: [] } });
    return;
  }
  if (method === "model/list") {
    send({
      id,
      result: {
        data: [
          { model: "gpt-6.2-sol", isDefault: true, inputModalities: ["text", "image"] },
          { model: "their-words-model", isDefault: false, inputModalities: ["text"] },
        ],
        nextCursor: null,
      },
    });
    return;
  }
  if (method === "thread/start") {
    const methodLog = process.env["APPLYCALM_METHOD_LOG"];
    if (methodLog !== undefined && methodLog !== "") appendFileSync(methodLog, "thread/start\n");
    send({ id, result: { thread: { id: "thread-1" } } });
    return;
  }
  if (method !== "turn/start") return;
  if (askLog === undefined || askLog === "") emitTurn(id);
  else askFirst(id);
}

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const parsed: unknown = JSON.parse(line);
  if (typeof parsed !== "object" || parsed === null) return;
  if (askLog !== undefined && "id" in parsed && parsed.id === "ask-1") {
    appendFileSync(askLog, `${JSON.stringify(parsed)}\n`);
    endTurn();
    return;
  }
  if (!("method" in parsed)) return;
  const id = "id" in parsed ? parsed.id : undefined;
  if (id !== undefined) handleRequest(parsed.method, id);
});
