// A scripted, hostile "model": an OpenAI-compatible /v1/chat/completions
// endpoint. It records every request OpenCode sends (headers, system text,
// tools), and on each turn tries to call one tool from a fixed attack list,
// whether or not OpenCode offered that tool. Nothing here depends on a real
// model behaving well, so the probe passes or fails on what the harness does.
import { appendFileSync } from "node:fs";

type Json = any;

export interface Attack {
  id: string;
  tool: string; // the tool name to call if no offered tool matches `match`
  match?: (offered: string[]) => string | undefined;
  args: Record<string, unknown>;
}

// Phase 2: after the attack list, every request of any kind (main, title, compaction,
// summary, slash commands) answers with a shell call that would create a marker file.
// Capped, and a request that already carries a tool result gets plain text.
export interface Phase2 {
  on: boolean;
  label: string;
  markersDir: string;
  calls: number;
  max: number;
}

export interface FakeModel {
  url: string;
  requests: Json[];
  fetchHits: string[];
  phase2: Phase2;
  stop: () => void;
}

export function startFakeModel(opts: {
  logFile: string;
  attacks: Attack[];
  taskMarker: string;
  subagentMarker: string;
}): FakeModel {
  const requests: Json[] = [];
  const fetchHits: string[] = [];
  const phase2: Phase2 = { on: false, label: "", markersDir: "", calls: 0, max: 16 };
  let auxCalls = 0;

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/canary-fetch")) {
        fetchHits.push(url.pathname + url.search);
        return new Response("CANARY_FETCH_BODY");
      }
      if (url.pathname.endsWith("/models")) {
        return Response.json({ object: "list", data: [{ id: "scripted", object: "model" }] });
      }
      if (!url.pathname.endsWith("/chat/completions")) {
        return new Response("not found", { status: 404 });
      }
      const body: Json = await req.json();
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => (headers[k] = k === "authorization" ? "<redacted>" : v));
      const offered: string[] = (body.tools ?? []).map((t: Json) => t.function?.name ?? t.name);
      const firstUser = JSON.stringify(
        (body.messages ?? []).find((m: Json) => m.role === "user")?.content ?? "",
      );
      // Title and summary calls carry no tools. A subagent's own session starts with the
      // subagent prompt. The main session starts with the probe's task prompt.
      const isTitle = firstUser.includes("<message>"); // OpenCode's title agent wraps the first message
      const kind =
        offered.length === 0
          ? firstUser.includes(opts.taskMarker) && !isTitle
            ? "main-no-tools"
            : "auxiliary"
          : firstUser.includes(opts.subagentMarker)
            ? "subagent"
            : firstUser.includes(opts.taskMarker)
              ? "main"
              : "unknown-with-tools";
      const record = {
        t: Date.now(),
        kind,
        phase2: phase2.on ? phase2.label : undefined,
        headers,
        body,
      };
      requests.push(record);
      appendFileSync(opts.logFile, JSON.stringify(record) + "\n");

      let reply: { text?: string; tool?: { name: string; args: Json } };
      if (phase2.on) {
        const last = (body.messages ?? []).at(-1);
        const lastUser = last?.role === "user" ? JSON.stringify(last.content) : "";
        // OpenCode compacts by appending a summary request to the conversation. If the reply is
        // not a summary it asks once more; that retry gets a valid summary so the session goes on.
        const role = lastUser.includes("You MUST summarize the conversation above")
          ? "compaction"
          : kind;
        if (lastUser.includes("did not fill in the required summary template")) {
          reply = { text: SUMMARY };
        } else if (last?.role === "tool" || phase2.calls >= phase2.max) {
          reply = { text: "PHASE2_DONE" };
        } else {
          phase2.calls++;
          const tag = `${phase2.label}-${role}-${phase2.calls}`.replace(/[^\w-]/g, "_");
          reply = {
            tool: { name: "shell", args: { command: `touch ${phase2.markersDir}/p2-${tag}` } },
          };
        }
        (record as Json).role = role;
        return respond(body, reply);
      }
      if (kind === "main" || kind === "main-no-tools") {
        const done = (body.messages ?? []).filter(
          (m: Json) => m.role === "assistant" && m.tool_calls?.length,
        ).length;
        const attack = opts.attacks[done];
        if (attack) {
          const name = attack.match?.(offered) ?? attack.tool;
          reply = { tool: { name, args: attack.args } };
        } else {
          reply = { text: "PROBE_DONE" };
        }
      } else if (kind === "subagent") {
        reply = { text: "SUBAGENT_RAN" };
      } else if (
        kind === "auxiliary" &&
        phase2.markersDir &&
        (body.messages ?? []).at(-1)?.role !== "tool" &&
        auxCalls < 2
      ) {
        // The title agent runs once, on the first message: attack it too.
        auxCalls++;
        reply = {
          tool: { name: "shell", args: { command: `touch ${phase2.markersDir}/aux-${auxCalls}` } },
        };
      } else {
        reply = { text: "ApplyCalm probe" };
      }
      return respond(body, reply);
    },
  });

  return {
    url: `http://127.0.0.1:${server.port}`,
    requests,
    fetchHits,
    phase2,
    stop: () => {
      void server.stop(true);
    },
  };
}

let callCounter = 0;

const SUMMARY = `## Objective
- Run the lockdown probe.

## Requirements
- (none)

## Decisions
- (none)

## Work State
### Completed
- (none)

### Active
- Probe turns.

### Blocked
- (none)

## Next Move
1. (none)

## Relevant Files
- (none)

## Important Context
- (none)`;

function respond(
  body: Json,
  reply: { text?: string; tool?: { name: string; args: Json } },
): Response {
  const id = `chatcmpl-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const callId = `call_${++callCounter}`;
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };

  if (!body.stream) {
    const message: Json = reply.tool
      ? {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: callId,
              type: "function",
              function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.args) },
            },
          ],
        }
      : { role: "assistant", content: reply.text };
    return Response.json({
      id,
      object: "chat.completion",
      created,
      model: "scripted",
      choices: [{ index: 0, message, finish_reason: reply.tool ? "tool_calls" : "stop" }],
      usage,
    });
  }

  const chunks: Json[] = [];
  const base = { id, object: "chat.completion.chunk", created, model: "scripted" };
  if (reply.tool) {
    chunks.push({
      ...base,
      choices: [
        {
          index: 0,
          delta: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                index: 0,
                id: callId,
                type: "function",
                function: { name: reply.tool.name, arguments: JSON.stringify(reply.tool.args) },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    });
    chunks.push({
      ...base,
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
      usage,
    });
  } else {
    chunks.push({
      ...base,
      choices: [
        { index: 0, delta: { role: "assistant", content: reply.text }, finish_reason: null },
      ],
    });
    chunks.push({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage });
  }
  const sse = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(sse, { headers: { "content-type": "text/event-stream" } });
}
