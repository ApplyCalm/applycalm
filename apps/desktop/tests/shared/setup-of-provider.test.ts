// Each call about a provider's setup takes a setup of that provider alone. Made-up ids only.
import { equal } from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { ProviderSignInSchema } from "../../src/shared/providers.ts";
import { CliReadSchema, OpenCodeReadSchema, PiReadSchema } from "../../src/shared/settings.ts";
import { PricedSchema } from "../../src/shared/usage.ts";

const setupOf = (provider: string) => `${provider}-0d8f2a6e-5b1c-4f7a-9e3d-000000000001`;

const takes = (account: string) => ({
  signIn: Schema.is(ProviderSignInSchema)({ provider: "claude", account }),
  cli: Schema.is(CliReadSchema)({ provider: "claude", account }),
  pi: Schema.is(PiReadSchema)({ account }),
  openCode: Schema.is(OpenCodeReadSchema)({ account, read: "direct" }),
});
const priced = (account: string | null) =>
  Schema.is(PricedSchema)({ provider: "claude", account, model: "claude/opus" });

void test("a call about one provider refuses the setup of another", () => {
  const none = { signIn: false, cli: false, pi: false, openCode: false };
  for (const [provider, taken] of [
    ["claude", { ...none, signIn: true, cli: true }],
    ["pi", { ...none, pi: true }],
    ["opencode", { ...none, openCode: true }],
    ["grok", none],
  ] as const)
    equal(JSON.stringify(takes(setupOf(provider))), JSON.stringify(taken), provider);
});

void test("a price names an account, or null for the provider's own", () => {
  equal(priced(null), true);
  equal(priced(setupOf("claude")), true);
  equal(priced(""), false);
});
