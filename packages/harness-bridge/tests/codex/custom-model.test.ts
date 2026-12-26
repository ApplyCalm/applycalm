// The locked catalog for a model the person typed in Settings (ARCHITECTURE §3.3). Made-up models.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { lockedCatalog, ModelNotInCatalog } from "../../src/codex/lockdown.ts";

const TOOLS_ON = {
  shell_type: "unified_exec",
  apply_patch_tool_type: "freeform",
  tool_mode: "code",
  multi_agent_version: "v2",
  experimental_supported_tools: ["clock"],
  supports_search_tool: true,
};
const TOOLS_OFF = {
  shell_type: "disabled",
  apply_patch_tool_type: null,
  tool_mode: null,
  multi_agent_version: null,
  experimental_supported_tools: [],
  supports_search_tool: false,
};
const listed = (slug: string, more: object = {}) => ({
  slug,
  display_name: slug.toUpperCase(),
  context_window: 9,
  supported_reasoning_levels: [{ effort: "high" }],
  ...TOOLS_ON,
  ...more,
});
const BUNDLED = {
  models: [listed("made-up"), listed("made-up-6"), listed("other", { context_window: 7 })],
};

/** The one entry a locked run of `model` starts with, once the person typed `custom`. */
const entryOf = async (
  model: string,
  custom: readonly string[] = [model],
  args: readonly string[] = [],
): Promise<Readonly<Record<string, unknown>> | undefined> => {
  const { models } = await Effect.runPromise(lockedCatalog(BUNDLED, model, args, custom));
  assert.equal(models.length, 1);
  return models[0];
};
const refused = (model: string, custom?: readonly string[]) =>
  Effect.runPromise(Effect.flip(lockedCatalog(BUNDLED, model, [], custom)));

void test("a typed model runs as the listed model whose name is the longest beginning of it", async () => {
  const like = { ...listed("made-up-6"), ...TOOLS_OFF };
  assert.deepEqual(await entryOf("made-up-6-mini"), { ...like, slug: "made-up-6-mini" });
  assert.deepEqual(await entryOf("team/made-up-6-mini"), { ...like, slug: "team/made-up-6-mini" });
  assert.equal((await entryOf("other-2"))?.["context_window"], 7);
});

void test("a typed model like no listed one gets what Codex takes for one it doesn't know", async () => {
  for (const model of ["else", "a/b/made-up", "a.b/made-up"])
    assert.deepEqual(await entryOf(model), {
      slug: model,
      display_name: model,
      context_window: 272_000,
      supported_reasoning_levels: [],
      ...TOOLS_OFF,
    });
});

void test("the tools of a typed model are off as a listed one's, and the person's arguments switch the same on", async () => {
  for (const args of [
    [],
    ["--enable", "shell_tool"],
    ["--enable", "code_mode", "--enable", "tool_search"],
    ["--enable", "multi_agent", "--enable", "sleep_tool"],
  ])
    for (const model of ["made-up-6-mini", "team/made-up-6", "else"]) {
      const own = await entryOf("made-up-6", [], args);
      const typed = await entryOf(model, [model], args);
      for (const field of Object.keys(TOOLS_OFF))
        assert.deepEqual(typed?.[field], own?.[field], `${model} ${field} ${args.join(" ")}`);
    }
});

void test("only a model the person typed runs from outside Codex's list", async () => {
  assert.ok((await refused("made-up-6-mini")) instanceof ModelNotInCatalog);
  assert.ok((await refused("made-up-6-mini", [])) instanceof ModelNotInCatalog);
  assert.ok((await refused("made-up-6-mini", ["made-up-6"])) instanceof ModelNotInCatalog);
  const none = lockedCatalog({ models: [] }, "typed", [], ["typed"]);
  assert.ok((await Effect.runPromise(Effect.flip(none))) instanceof ModelNotInCatalog);
});

void test("a listed model's catalog is the same whatever models the person typed", async () => {
  const [first] = BUNDLED.models;
  const before = JSON.stringify({ ...first, ...TOOLS_OFF });
  for (const custom of [[], ["made-up"], ["made-up-6-mini", "else"]])
    assert.equal(JSON.stringify(await entryOf("made-up", custom)), before);
});
