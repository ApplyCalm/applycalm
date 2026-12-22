// The options an ac_ask_user question carries, over MCP on a real workspace folder.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runsOf } from "@applycalm/core/runs";
import { call, store, withRun } from "./fill-run.ts";

void test("a question carries the options its form offers, and is refused with too many, an empty one or one naming a field only the person fills", () =>
  withRun("questions", async ({ server, folder, application, asked }) => {
    const HEARD = "How did you hear about us?";
    for (const options of [
      Array.from({ length: 13 }, (_, at) => `Place ${at}`),
      ["LinkedIn", ""],
      ["LinkedIn", "  "],
      ["x".repeat(301)],
    ]) {
      const result = await call(server, "ac_ask_user", { question: HEARD, options });
      assert.ok(result === undefined || result.isError, JSON.stringify(options).slice(0, 80));
    }
    const naming = { question: "What can you show us?", options: ["Passport number", "A letter"] };
    const refused = await call(server, "ac_ask_user", naming);
    assert.equal(refused?.isError, true);
    assert.match(
      refused?.content[0]?.text ?? "",
      /shows no option whose words name .* with no options/,
    );
    assert.equal(asked(), 0);
    const options = ["LinkedIn", "A friend", "Other"];
    const kept = await call(server, "ac_ask_user", { question: HEARD, options });
    assert.equal(kept?.isError, false);
    const [event] = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(event?.kind === "question" ? event.options : [], options);
  }));
