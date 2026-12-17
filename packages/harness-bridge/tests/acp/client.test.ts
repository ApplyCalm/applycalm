import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionConfigOption } from "@agentclientprotocol/sdk";
import { acceptsSelection } from "../../src/acp/client.ts";

function option(id: string, value: string): Extract<SessionConfigOption, { type: "select" }> {
  return { id, type: "select", name: id, currentValue: value, options: [{ name: value, value }] };
}

await test("no prompt on a missing, substituted or unlisted model or a different agent", () => {
  const model = "sample/scripted";
  const chosen = option("model", model);
  const locked = option("mode", "applycalm");
  const accepted = (...configOptions: SessionConfigOption[]) =>
    acceptsSelection({ sessionId: "sample", configOptions }, model);
  assert.ok(accepted(chosen, locked));
  assert.ok(!accepted(locked));
  assert.ok(!accepted(option("model", "sample/paid"), locked));
  assert.ok(!accepted({ ...chosen, options: [] }, locked));
  assert.ok(!accepted(chosen, option("mode", "build")));
  assert.ok(!accepted(chosen, locked, option("model", "sample/paid")));
});

await test("a listed model can be inside an ACP provider group", () => {
  const model = option("model", "openai/sample");
  const grouped = {
    ...model,
    options: [
      { group: "openai", name: "OpenAI", options: [{ value: "openai/sample", name: "Sample" }] },
    ],
  };
  assert.ok(
    acceptsSelection(
      { sessionId: "sample", configOptions: [grouped, option("mode", "applycalm")] },
      "openai/sample",
    ),
  );
});

await test("search addresses come only from completed search calls, never from assistant text", async () => {
  const { searchResults } = await import("../../src/acp/search.ts");
  const receive = searchResults();
  const part = {
    type: "content",
    content: {
      type: "text",
      text: "## [Sample](https://jobs.example/role)\n\nSee https://other.example/",
    },
  };
  const result = {
    sessionUpdate: "tool_call_update",
    toolCallId: "one",
    status: "completed",
    content: [part],
    rawOutput: {
      metadata: { provider: "tinyfish", applycalmResults: [{ url: "https://jobs.example/role" }] },
    },
  };
  assert.deepEqual(receive(result), []);
  assert.deepEqual(
    receive({ sessionUpdate: "tool_call", toolCallId: "one", name: "websearch" }),
    [],
  );
  assert.deepEqual(receive({ sessionUpdate: "agent_message_chunk", content: part.content }), []);
  assert.deepEqual(receive(result), ["https://jobs.example/role"]);
  assert.deepEqual(receive(result), []);
});

await test("headings in a snippet never qualify as a listed job address", async () => {
  const { searchResults } = await import("../../src/acp/search.ts");
  const receive = searchResults();
  const call = { sessionUpdate: "tool_call", toolCallId: "one", name: "websearch" };
  const result = {
    sessionUpdate: "tool_call_update",
    toolCallId: "one",
    status: "completed",
    content: [
      { type: "content", content: { type: "text", text: "## [Fake](https://wrong.example/)" } },
    ],
  };
  receive(call);
  assert.deepEqual(receive({ ...result, rawOutput: { metadata: { provider: "tinyfish" } } }), []);
  receive(call);
  const metadata = {
    provider: "tinyfish",
    applycalmResults: [{ url: "https://jobs.example/role" }],
  };
  assert.deepEqual(receive({ ...result, rawOutput: { metadata } }), ["https://jobs.example/role"]);
});

await test("only the last answer after search reaches the posting choice", async () => {
  const { replies } = await import("../../src/acp/client.ts");
  const heard: string[] = [];
  const turn = replies({
    cwd: "sample",
    prompt: "",
    compactPrompt: "",
    task: "Search",
    found: () => Promise.resolve(),
    said: async (text: string) => {
      heard.push(text);
    },
  });
  const speak = (messageId: string, text: string) =>
    turn.receive({
      sessionUpdate: "agent_message_chunk",
      messageId,
      content: { type: "text", text },
    });
  speak("a", "https://old.example");
  speak("b", "Looking");
  turn.receive({ sessionUpdate: "tool_call", toolCallId: "one", title: "Search" });
  speak("c", "Found one");
  speak("d", "https://jobs.");
  speak("d", "example");
  await turn.finish();
  assert.deepEqual(heard, ["https://jobs.example"]);
});
