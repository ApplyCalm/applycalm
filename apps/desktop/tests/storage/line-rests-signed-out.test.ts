// The line of applications that waits while nobody is signed in to the AI account of the next one
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseAgent } from "@applycalm/core/agent-choices";
import { phoneAsker } from "../../src/main/asker.ts";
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
const CHECKED = {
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
} satisfies KnownEntry;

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
        app.tells(OUT);
      });
      // One on another account goes on.
      (await app.nth(1, t.signal)).end();
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[third], ["codex"]]);
      // No time ends it, so no timer waits.
      assert.equal(app.timers.length, 0);
      app.tells(CHECKED);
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
        app.tells({ ...OUT, account: WORK.id });
      });
      assert.equal((await app.nth(1, t.signal)).application, third);
      assert.deepEqual(await waitsFor(app), [WORK.name]);
      app.started[0]?.end();
    }),
);

void test("Start now starts and moves nothing while nobody is signed in", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const before = restingLine(workspace);
    before.places.now = 0;
    for (const one of [first, second]) await before.ask(one);
    // After a restart a row offers it, as an older phone app does for each.
    const app = restingLine(workspace);
    app.places.now = 3;
    app.tells(OUT);
    const order = async () =>
      (await app.line.view()).entries.map(({ application }) => Number(application));
    assert.deepEqual(await waitsFor(app), [undefined, undefined]);
    assert.equal(await app.line.startNow(second), "signedOut");
    assert.deepEqual([startedOf(app), await order()], [[], [first, second]]);
    // The row says why it waits, and the press counts once someone signed in.
    assert.deepEqual(await waitsFor(app), [undefined, "codex"]);
    app.tells(CHECKED);
    assert.equal((await app.nth(1, t.signal)).application, second);
    app.started[0]?.end();
  }),
);

void test(
  "a phone's Start now with nobody signed in leaves the person's own ask theirs",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first] = await three(workspace);
      const app = restingLine(workspace);
      app.places.now = 0;
      await app.ask(first);
      app.places.now = 1;
      app.tells(OUT);
      let allowed = true;
      const phone = phoneAsker(() => allowed, 9);
      assert.equal(await app.line.startNow(first, phone), "signedOut");
      // The person removes that phone, and the line still goes on with what they asked for.
      allowed = false;
      assert.deepEqual(await waitsFor(app), ["codex"]);
      app.tells(CHECKED);
      assert.equal((await app.nth(1, t.signal)).application, first);
      app.started[0]?.end();
    }),
);

void test("a start anyway at a limit is none once nobody is signed in", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second] = await three(workspace);
    const app = restingLine(workspace);
    await app.endsWith(first, [second], async () => {
      await ran(workspace, first, OWN, inHours(3));
      app.places.now = 0;
    });
    assert.equal(await app.line.startNow(second), "first");
    assert.deepEqual(await waitsFor(app), [undefined]);
    app.tells(OUT);
    app.places.now = 1;
    await app.line.next();
    assert.deepEqual([startedOf(app), await waitsFor(app)], [[], ["codex"]]);
    app.tells(CHECKED);
    assert.equal((await app.nth(1, t.signal)).application, second);
    app.started[0]?.end();
  }),
);

void test("the others wait beside a turn that tries the account", LIMIT, (t) =>
  inWorkspace(async (workspace) => {
    const [first, second, third] = await three(workspace);
    const app = restingLine(workspace);
    app.places.now = 3;
    app.tells(OUT);
    // As Try again does on the one that failed.
    void app.ask(first);
    await app.nth(1, t.signal);
    for (const one of [second, third]) await app.ask(one);
    const trying = (await app.line.view()).entries.map(({ rests }) => rests?.trying);
    assert.deepEqual([startedOf(app), trying], [[first], [true, true]]);
    app.started[0]?.end();
    await app.line.next();
    assert.deepEqual(await waitsFor(app), ["codex", "codex"]);
    app.tells(CHECKED);
    await app.nth(3, t.signal);
    assert.deepEqual(startedOf(app), [first, second, third]);
    for (const turn of app.started) turn.end();
  }),
);

/** Two setups of Claude Code in one folder, so with one sign-in. */
const SIDE = "claude-0d8f2a6e-5b1c-4f7a-9e3d-2c4b6a8f1e07";
const TWO: Settings = { ...CODEX, setups: [{ id: SIDE, name: "Side" }] };
const listed = (account?: string): KnownEntry => ({
  kind: "cli",
  provider: "claude",
  ...(account === undefined ? {} : { account }),
  catalog: { state: "models", models: [{ id: "claude/opus", name: "Opus" }] },
});
const claudeOut: KnownEntry = { kind: "refused", provider: "claude", why: "signedOut" };

void test(
  "setups on one sign-in have one answer, the newest of any, in each order of the line",
  LIMIT,
  (t) =>
    inWorkspace(async (workspace) => {
      const [first, second] = await three(workspace);
      await workspace(chooseAgent(first, choiceOfShown({ ...CLAUDE, account: SIDE })));
      await workspace(chooseAgent(second, choiceOfShown(CLAUDE)));
      for (const order of [
        [first, second],
        [second, first],
      ]) {
        const app = restingLine(workspace, {}, TWO);
        app.places.now = 0;
        for (const one of order) await app.ask(one);
        // Only one of the two was asked each time.
        app.tells(listed(SIDE), claudeOut);
        assert.deepEqual((await waitsFor(app)).length, 2);
        assert.ok((await waitsFor(app)).every((who) => who === "claude" || who === "Side"));
        app.tells(claudeOut, listed(SIDE));
        assert.deepEqual(await waitsFor(app), [undefined, undefined]);
        for (const one of order) await app.line.remove(one);
      }
      t.signal.throwIfAborted();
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
      // A check that failed proves nothing.
      app.tells({ ...CHECKED, overview: { ...CHECKED.overview, state: "error", signedIn: false } });
      await app.line.next();
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[], ["codex"]]);
      // Someone signed in with Codex itself, and a check in Settings found the account.
      app.tells(CHECKED);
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
      app.tells({ kind: "refused", provider: "pi", why: "signedOut", vendor: "openai" });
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
        app.tells(OUT);
      });
      assert.deepEqual([startedOf(app), await waitsFor(app)], [[], ["codex"]]);
      app.tells();
      assert.deepEqual(await waitsFor(app), ["limit"]);
    }),
);
