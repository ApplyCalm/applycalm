// ApplyCalm's stand-in tool server, built with Effect's McpServer over stdio.
// ac_ping answers at once. ac_ask_user waits for an answer file, the way the
// real question card will wait for a person.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { argv, pid } from "node:process";
import { NodeRuntime, NodeStdio } from "@effect/platform-node";
import { Effect, Layer, Schema } from "effect";
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai";

const [logFile, answerFile] = argv.slice(2);
if (!logFile || !answerFile) throw new Error("usage: mcp-server.ts <logFile> <answerFile>");

const log = (entry: Record<string, unknown>) =>
  appendFileSync(logFile, JSON.stringify({ t: Date.now(), pid, ...entry }) + "\n");

writeFileSync(`${logFile}.started`, String(pid));

const Ping = Tool.make("ac_ping", {
  description: "ApplyCalm test tool. Echoes the text back.",
  parameters: Schema.Struct({ text: Schema.String }),
  success: Schema.String,
});

const AskUser = Tool.make("ac_ask_user", {
  description: "ApplyCalm test tool. Asks the person a question and waits for the answer.",
  parameters: Schema.Struct({ question: Schema.String }),
  success: Schema.String,
});

const tools = Toolkit.make(Ping, AskUser);

const waitForAnswer = Effect.gen(function* () {
  while (!existsSync(answerFile)) yield* Effect.sleep("100 millis");
  return readFileSync(answerFile, "utf8");
});

const handlers = tools.toLayer({
  ac_ping: ({ text }) =>
    Effect.sync(() => {
      log({ tool: "ac_ping", text });
      return `pong: ${text}`;
    }),
  ac_ask_user: ({ question }) =>
    Effect.gen(function* () {
      log({ tool: "ac_ask_user", event: "waiting", question });
      const answer = yield* waitForAnswer;
      log({ tool: "ac_ask_user", event: "answered", answer });
      return answer;
    }).pipe(
      Effect.onInterrupt(() =>
        Effect.sync(() => log({ tool: "ac_ask_user", event: "interrupted" })),
      ),
    ),
});

const server = McpServer.layerStdio({
  name: "applycalm",
  version: "0.0.0",
  protocols: [
    McpProtocol.v2026_07_28,
    McpProtocol.v2025_11_25,
    McpProtocol.v2025_06_18,
    McpProtocol.v2025_03_26,
    McpProtocol.v2024_11_05,
  ],
  registrations: McpServer.toolkit(tools).pipe(Layer.provide(handlers)),
}).pipe(Layer.provide(NodeStdio.layer));

NodeRuntime.runMain(Layer.launch(server));
