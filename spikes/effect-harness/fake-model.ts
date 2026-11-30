// A scripted OpenAI-compatible model on node:http, so the spike runs on Node
// as well as Bun. A user message "CALL <tool> <json>" makes it call the offered
// tool whose name ends with <tool>. After a tool result it answers in text.
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type Json = any;

export interface FakeModel {
  url: string;
  offered: () => string[];
  stop: () => Promise<void>;
}

const lastText = (messages: Json[]): string => {
  const last = messages.at(-1);
  if (!last || last.role !== "user") return "";
  if (typeof last.content === "string") return last.content;
  return (last.content ?? []).map((part: Json) => part.text ?? "").join(" ");
};

const decide = (body: Json): { text?: string; tool?: { name: string; args: Json } } => {
  const messages: Json[] = body.messages ?? [];
  const offered: string[] = (body.tools ?? []).map((t: Json) => t.function?.name ?? t.name);
  if (offered.length === 0) return { text: "Spike" };
  if (messages.at(-1)?.role === "tool") {
    const result = JSON.stringify(messages.at(-1).content).slice(0, 200);
    return { text: `DONE ${result}` };
  }
  const [, wanted, args] = /CALL (\S+) (\{.*\})/.exec(lastText(messages)) ?? [];
  if (!wanted || !args) return { text: "NO_DIRECTIVE" };
  const name = offered.find((n) => n.endsWith(wanted));
  if (!name) return { text: `NOT_OFFERED ${wanted} in ${offered.join(",")}` };
  return { tool: { name, args: JSON.parse(args) } };
};

let calls = 0;

const sse = (reply: ReturnType<typeof decide>): string => {
  const base = {
    id: `chatcmpl-${++calls}`,
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model: "scripted",
  };
  const delta = reply.tool
    ? {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            index: 0,
            id: `call_${calls}`,
            type: "function",
            function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.args) },
          },
        ],
      }
    : { role: "assistant", content: reply.text };
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
  const chunks = [
    { ...base, choices: [{ index: 0, delta, finish_reason: null }] },
    {
      ...base,
      choices: [{ index: 0, delta: {}, finish_reason: reply.tool ? "tool_calls" : "stop" }],
      usage,
    },
  ];
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
};

export const startFakeModel = async (logFile: string): Promise<FakeModel> => {
  let offered: string[] = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk: string) => (raw += chunk));
    req.on("end", () => {
      if (req.url?.endsWith("/models")) {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ object: "list", data: [{ id: "scripted", object: "model" }] }));
        return;
      }
      const body: Json = JSON.parse(raw || "{}");
      const tools: string[] = (body.tools ?? []).map((t: Json) => t.function?.name ?? t.name);
      if (tools.length > 0) offered = tools;
      const reply = decide(body);
      appendFileSync(logFile, JSON.stringify({ t: Date.now(), tools, reply }) + "\n");
      res.setHeader("content-type", "text/event-stream");
      res.end(sse(reply));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    offered: () => offered,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};
