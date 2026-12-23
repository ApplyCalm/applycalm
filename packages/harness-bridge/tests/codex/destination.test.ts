// Where a Codex would send a run, read with no thread started (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { readDestination } from "../../src/codex/destination.ts";
import { ConfigUnread } from "../../src/codex/provider.ts";
import { type Asked, stubClient } from "./stub-client.ts";

const AT = { cwd: "/made-up/run", env: {} };
const HOUSE = "https://llm.made-up.example/v1";

void test("a Codex says where it sends its runs with no thread started, and each place has its own mark", async () => {
  const calls: Asked[] = [];
  const read = (config: Readonly<Record<string, unknown>>) =>
    Effect.runPromise(readDestination(stubClient(config, calls), AT));
  const own = await read({});
  assert.deepEqual([own.name, own.address, own.backend], [null, null, undefined]);
  const house = await read({ openai_base_url: HOUSE });
  assert.equal(house.address, "https://llm.made-up.example");
  const moved = await read({ openai_base_url: `${HOUSE}/other` });
  assert.notEqual(moved.hash, house.hash);
  assert.ok(!calls.some(({ method }) => method.startsWith("thread")));
});

void test("a Codex whose settings do not say where its runs go is unread", async () => {
  const client = stubClient({ openai_base_url: 7 }, []);
  const failed = await Effect.runPromise(Effect.flip(readDestination(client, AT)));
  assert.ok(failed instanceof ConfigUnread);
});
