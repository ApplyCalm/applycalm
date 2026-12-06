import assert from "node:assert/strict";
import { test } from "node:test";
import {
  modelTraits,
  offeredChoice,
  shownEffort,
  shownSpeed,
  STANDARD_SPEED,
} from "../../src/codex/traits.ts";

// The shape of an entry of `codex debug models --bundled`, as Codex 0.174 prints it.
const ENTRY = {
  slug: "gpt-6.2-sol",
  default_reasoning_level: "low",
  supported_reasoning_levels: [
    { effort: "low", description: "Fast responses" },
    { effort: "medium", description: "Balanced" },
    { effort: "high", description: "Deeper" },
    { effort: "xhigh", description: "Extra deep" },
    { effort: "max", description: "Maximum reasoning" },
    { effort: "ultra", description: "Maximum reasoning with automatic task delegation" },
  ],
  service_tiers: [{ id: "priority", name: "Fast", description: "2x speed, increased usage" }],
  additional_speed_tiers: ["fast"],
};

void test("modelTraits reads a model's efforts and speeds, without ultra", () => {
  assert.deepEqual(modelTraits(ENTRY), {
    efforts: ["low", "medium", "high", "xhigh", "max"],
    defaultEffort: "low",
    speeds: [{ id: "priority", name: "Fast" }],
    defaultSpeed: STANDARD_SPEED,
  });
});

void test("modelTraits takes the catalog's default speed when it lists that speed", () => {
  const traits = modelTraits({ ...ENTRY, default_service_tier: "priority" });
  assert.equal(traits.defaultSpeed, "priority");
  assert.equal(modelTraits({ ...ENTRY, default_service_tier: "turbo" }).defaultSpeed, "default");
});

void test("modelTraits names the deprecated speed list when the catalog has no tiers", () => {
  const traits = modelTraits({ ...ENTRY, service_tiers: [] });
  assert.deepEqual(traits.speeds, [{ id: "fast", name: "fast" }]);
});

void test("a model whose entry lists neither, or lists them another way, offers neither", () => {
  const none = { efforts: [], defaultEffort: null, speeds: [], defaultSpeed: "default" };
  assert.deepEqual(modelTraits({ slug: "gpt-5" }), none);
  assert.deepEqual(modelTraits({ slug: "gpt-5", supported_reasoning_levels: "high" }), none);
});

void test("offeredChoice keeps only what the model offers", () => {
  const traits = modelTraits(ENTRY);
  assert.deepEqual(offeredChoice(traits, { effort: "max", serviceTier: "priority" }), {
    effort: "max",
    serviceTier: "priority",
  });
  assert.deepEqual(offeredChoice(traits, { serviceTier: STANDARD_SPEED }), {
    serviceTier: "default",
  });
  assert.deepEqual(offeredChoice(traits, { effort: "ultra", serviceTier: "turbo" }), {});
  assert.deepEqual(offeredChoice(traits, {}), {});
});

void test("a model that lists no speeds is sent none, not even Standard, as T3 Code sends it", () => {
  const traits = modelTraits({ ...ENTRY, service_tiers: [], additional_speed_tiers: [] });
  assert.deepEqual(offeredChoice(traits, { effort: "high", serviceTier: STANDARD_SPEED }), {
    effort: "high",
  });
});

void test("Settings shows the effort a run uses: the choice, then Codex's config, then the default", () => {
  const traits = modelTraits(ENTRY);
  assert.equal(shownEffort(traits, "high", "medium"), "high");
  assert.equal(shownEffort(traits, undefined, "medium"), "medium");
  assert.equal(shownEffort(traits, "ultra", "turbo"), "low");
  assert.equal(shownEffort(modelTraits({ slug: "gpt-5" }), "high", null), null);
});

void test("Settings shows the speed a run uses, reading Codex's fast as its Fast tier", () => {
  const traits = modelTraits(ENTRY);
  assert.equal(shownSpeed(traits, "default", "priority"), "default");
  assert.equal(shownSpeed(traits, undefined, "fast"), "priority");
  assert.equal(shownSpeed(traits, undefined, "priority"), "priority");
  assert.equal(shownSpeed(traits, "turbo", null), "default");
});
