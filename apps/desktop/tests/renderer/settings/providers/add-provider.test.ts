// What the person gives in the steps of Add provider, before the account is saved.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  atStep,
  fieldsOf,
  lookOf,
  newDraft,
  onProvider,
  setupToAdd,
  withFields,
  withLook,
} from "../../../../src/renderer/settings/providers/add-provider.ts";

const START = newDraft("Work");

void test("the steps go on to the fields once the account has a name, and stop at an empty one", () => {
  assert.equal(atStep(START, "tool").step, "tool");
  const unnamed = withLook(START, { name: "  " });
  const stopped = atStep(unnamed, "tool");
  assert.deepEqual([stopped.step, stopped.tried], ["name", true]);
  // Going back asks for nothing, and another provider has a name of its own.
  assert.equal(atStep(stopped, "provider").step, "provider");
  assert.equal(onProvider(stopped, "claude").tried, false);
});

void test("each provider keeps its own name, color and fields while another one is looked at", () => {
  const codex = withLook(START, { name: "Shop", colour: "blue" });
  const claude = withFields(onProvider(codex, "claude"), { provider: "claude", args: "--chrome" });
  assert.deepEqual(lookOf(claude), { name: "Work", colour: null });
  assert.deepEqual(fieldsOf(claude, "claude"), { args: "--chrome" });
  assert.deepEqual(fieldsOf(claude, "codex"), {});
  assert.deepEqual(lookOf(onProvider(claude, "codex")), { name: "Shop", colour: "blue" });
});

void test("a locked value stays with the draft and never comes back to its field", () => {
  const key = { name: "MADE_UP_KEY", sensitive: true };
  const typed = withFields(onProvider(START, "pi"), {
    provider: "pi",
    variables: [{ ...key, value: "made-up" }],
  });
  assert.deepEqual(fieldsOf(typed, "pi"), { variables: [key] });
  // The rows send a value they no longer have without it, as they do once it is saved.
  const more = withFields(typed, {
    provider: "pi",
    variables: [key, { name: "REGION", sensitive: false, value: "eu" }],
  });
  assert.deepEqual(setupToAdd(more), {
    name: "Work",
    tool: {
      provider: "pi",
      variables: [
        { ...key, value: "made-up" },
        { name: "REGION", sensitive: false, value: "eu" },
      ],
    },
  });
  const gone = withFields(more, { provider: "pi", variables: [] });
  assert.deepEqual(setupToAdd(gone).tool.variables, []);
});

void test("the account is added with a clean name, its color and the fields that hold something", () => {
  const named = withLook(onProvider(START, "claude"), { name: " Home ", colour: "green" });
  const filled = withFields(withFields(named, { provider: "claude", path: "/made/up/claude" }), {
    provider: "claude",
    home: "",
  });
  assert.deepEqual(setupToAdd(filled), {
    name: "Home",
    colour: "green",
    tool: { provider: "claude", path: "/made/up/claude" },
  });
});
