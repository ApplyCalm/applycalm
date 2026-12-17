import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, run, view, NOW, WORDS } from "./fill-view.ts";

void test("an OpenCode application does not ask to send data to the previous Codex provider", () => {
  const job = view([
    run([{ kind: "provider", provider: "https://llm.example/v1", at: at(1) }], "failed"),
  ]);
  const switched = {
    ...job,
    agent: { ...job.agent, openCode: true as const, model: "openai/sample" },
  };
  assert.ok(!applicationOf(switched, WORDS, NOW).feed.some((item) => item.kind === "provider"));
});
