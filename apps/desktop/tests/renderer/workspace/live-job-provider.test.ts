import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, run, view, NOW, WORDS } from "./fill-view.ts";

void test("the question says when ApplyCalm asks it before every run", () => {
  const asks = { kind: "provider", provider: "Amazon Bedrock", eachTime: true } as const;
  const { feed } = applicationOf(view([run([{ ...asks, at: at(1) }], "failed")]), WORDS, NOW);
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "provider" ? [[item.provider, item.eachTime]] : [])),
    [["Amazon Bedrock", true]],
  );
});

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

void test("a pending search offers retry when the account or harness changes", () => {
  const job = view([
    run(
      [
        {
          kind: "agentUsed",
          account: null,
          accountName: null,
          model: null,
          effort: null,
          serviceTier: null,
          at: at(0),
        },
        { kind: "provider", provider: "https://llm.example/v1", at: at(1) },
      ],
      "failed",
    ),
  ]);
  for (const agent of [
    { ...job.agent, account: "work" },
    { ...job.agent, openCode: true as const },
  ]) {
    const { feed } = applicationOf({ ...job, agent }, WORDS, NOW);
    assert.equal(feed.at(-1)?.kind, "ended");
    assert.ok(!feed.some((item) => item.kind === "provider"));
  }
});
