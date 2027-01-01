// The line of applications that waits while nobody is signed in to the AI account of the next one
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { choiceOfShown } from "../../src/main/run-agent.ts";
import type { KnownEntry } from "../../src/shared/known-providers.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { LIMIT, three } from "./job-line-setup.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { restingLine } from "./line-rests-setup.ts";
import { CLAUDE, CODEX, inHours, OWN, ran, WORK } from "./stand-in-setup.ts";

const OUT: KnownEntry = { kind: "refused", provider: "codex", why: "signedOut" };
/** What a check of the person's own Codex says while an account is signed in. */
const CHECKED: KnownEntry = {
  kind: "codex",
  account: null,
  overview: {
    state: "ready",
    binaryPath: null,
    configuredPath: null,
    version: "1.0.0",
    signedIn: true,
    accountKind: "chatgpt",
    selectedModel: null,
    activeModel: null,
    ownModel: null,
    configuredEffort: null,
    configuredServiceTier: null,
    models: [],
    checkedAt: "2026-12-30T15:00:00.000Z",
    missingFiles: false,
  },
};

const pi = (model: string): Agent => ({ ...OWN, pi: true, model });
const startedOf = ({ started }: Pick<ReturnType<typeof restingLine>, "started">) =>
  started.map(({ application }) => application);
/** Whom each entry waits for to sign in, "limit" at a usage limit and undefined for one that rests not. */
const waitsFor = async ({ line }: Pick<ReturnType<typeof restingLine>, "line">) =>
  (await line.view()).entries.map(({ rests }) => {
    if (rests === undefined || !("signedOut" in rests)) return rests && "limit";
    return rests.agent.accountName ?? rests.agent.cli ?? "codex";
  });

void test(
  "the others start no run once the first found nobody signed in, until someone is",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      const app = restingLine(workspace);
      await workspace(chooseAgent(third, choiceOfShown(CLAUDE)));
      await app.endsWith(first, [second, third], async () => {
        app.known.now = [OUT];
      });
      // One on another account goes on.
      (await app.nth(1, t.signal)).end();
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[third], ["codex"]]);
      // No time ends it, so no timer waits.
      assert.equal(app.timers.length, 0);
      app.known.now = [];
      await app.line.next();
      assert.equal((await app.nth(2, t.signal)).application, second);
      app.started[1]?.end();
    }),
);

void test(
  "the line names the account the person added, and only its own sign-in counts",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second, third] = await three(workspace);
      const app = restingLine(workspace);
      await workspace(chooseAgent(second, choiceOfShown({ ...OWN, account: WORK.id })));
      await app.endsWith(first, [second, third], async () => {
        app.known.now = [{ ...OUT, account: WORK.id }];
      });
      assert.equal((await app.nth(1, t.signal)).application, third);
      assert.deepEqual(await waitsFor(app), [WORK.name]);
      app.started[0]?.end();
    }),
);

void test("Start now tries the account, and the others wait for how that ends", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    app.places.now = 0;
    app.known.now = [OUT];
    for (const one of [first, second]) await app.ask(one);
    app.places.now = 3;
    await app.line.next();
    assert.deepEqual(startedOf(app), []);
    assert.equal(await app.line.startNow(first), "started");
    await app.nth(1, t.signal);
    // One asked for now waits beside the try too.
    await app.ask(third);
    const trying = (await app.line.view()).entries.map(({ rests }) => rests?.trying);
    assert.deepEqual([startedOf(app), trying], [[first], [true, true]]);
    // Its turn worked, so someone is signed in.
    app.known.now = [];
    app.started[0]?.end();
    await app.nth(3, t.signal);
    assert.deepEqual(startedOf(app), [first, second, third]);
    for (const turn of app.started) turn.end();
  }),
);

void test(
  "a sign-out in the app holds the line with no check, until an account answers",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second] = await three(workspace);
      const settings: Settings = {
        ...CODEX,
        signedIn: { codex: inHours(-1) },
        signedOut: ["codex"],
      };
      const app = restingLine(workspace, {}, settings);
      await app.endsWith(first, [second], async () => undefined);
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[], ["codex"]]);
      // Someone signed in with Codex itself, and a check in Settings found the account.
      app.known.now = [CHECKED];
      await app.line.next();
      (await app.nth(1, t.signal)).end();
    }),
);

void test("the missing key of one company holds no model of another", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    await workspace(chooseAgent(second, choiceOfShown(pi("openai/sample"))));
    await workspace(chooseAgent(third, choiceOfShown(pi("mistral/sample"))));
    await app.endsWith(first, [second, third], async () => {
      app.known.now = [{ kind: "refused", provider: "pi", why: "signedOut", vendor: "openai" }];
    });
    assert.equal((await app.nth(1, t.signal)).application, third);
    app.started[0]?.end();
  }),
);

void test(
  "signed out at a usage limit, the line says to sign in, as the reset starts nothing",
  LIMIT,
  () =>
    inWorkspace(async (workspace) => {
      const [first, second] = await three(workspace);
      const app = restingLine(workspace);
      await app.endsWith(first, [second], async () => {
        await ran(workspace, first, OWN, inHours(3));
        app.known.now = [OUT];
      });
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[], ["codex"]]);
      app.known.now = [];
      assert.deepEqual(await waitsFor(app), ["limit"]);
    }),
);
