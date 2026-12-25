// What of a provider's last answers goes when its tool can't start any more.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderId } from "../../src/shared/providers.ts";
import { forgetUnreadable } from "../../src/main/known-entries.ts";
import { toolsOf } from "./tools-of.ts";

const variables = [{ name: "SAMPLE_KEY", sensitive: true }];

void test("only a tool whose saved value can't be read loses its last answers", () => {
  const forgotten: ProviderId[] = [];
  const known = { forget: (id: ProviderId) => void forgotten.push(id) };
  const tools = toolsOf({}, () => ({
    language: "en",
    appearance: "light",
    tools: { pi: { variables }, opencode: { variables }, grok: { home: "/mine" } },
  }));
  for (const id of ["pi", "opencode", "grok", "claude"] as const)
    forgetUnreadable(known, tools, id);
  assert.deepEqual(forgotten, ["pi", "opencode"]);
});
