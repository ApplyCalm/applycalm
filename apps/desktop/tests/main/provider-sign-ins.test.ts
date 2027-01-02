// Signing in to a provider's own tool and out of it, on stand-ins for the tools that open no page.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { Effect } from "effect";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { cliCatalog } from "../../src/main/cli-catalog.ts";
import { runCounts } from "../../src/main/cli-runs.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { providerSignIns, runsFolder } from "../../src/main/provider-sign-ins.ts";
import { CLOSED } from "../../src/main/vendor-sign-in.ts";
import type { ProviderSignInPage } from "../../src/shared/providers.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { toolsOf } from "./tools-of.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-provider-sign-ins-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** How long a stand-in has to say that it began. */
const CUE_MS = 10_000;
const COMMANDS = { claude: "claude", antigravity: "agy", grok: "grok", kiro: "kiro-cli" };

/** The settings of `tool`, and how the person saves another place for it, where there is none. */
function movable(folder: string, tool: CliProvider) {
  let settings: Settings = { language: "en", appearance: "system" };
  return {
    now: () => settings,
    moveTool: () => {
      settings = { ...settings, tools: { [tool]: { path: join(folder, "no-tool") } } };
    },
  };
}

type Limits = Partial<Record<"limitMs" | "stopMs", number>>;

function computer(name: string, tool: CliProvider, limits: Limits = {}) {
  const folder = join(root, name);
  const bin = join(folder, "bin");
  // A Mac keeps the data folder under "Application Support".
  const runsDir = join(folder, "Application Support", "runs");
  mkdirSync(bin, { recursive: true });
  mkdirSync(runsDir, { recursive: true });
  plantCli(bin, tool, COMMANDS[tool]);
  const cue = (file: string) => writeFileSync(join(bin, file), "");
  cue(`${tool}-signed-out`);
  const pages: ProviderSignInPage[] = [];
  const opened: string[] = [];
  const changed: string[] = [];
  const closed = new AbortController();
  const runs = runCounts();
  const settings = movable(folder, tool);
  let heard: (() => void) | undefined;
  const signIns = providerSignIns({
    searchRoots: searchRoots({ path: "", home: "", providerRoot: folder, platform: "darwin" }),
    tools: toolsOf({ PATH: process.env["PATH"] ?? "", OPENAI_API_KEY: "sample" }, settings.now),
    runsDir,
    cliCatalog: cliCatalog(),
    runs,
    closed: closed.signal,
    open: async (link) => {
      opened.push(link);
      return true;
    },
    tell: (page) => {
      pages.push(page);
      heard?.();
    },
    signInChanged: async (provider, _account, to) => {
      changed.push(to === undefined ? provider : `${provider} ${to}`);
    },
    ...limits,
  });
  return {
    bin,
    runsDir,
    cue,
    pages,
    opened,
    changed,
    closed,
    runs,
    signIns,
    moveTool: settings.moveTool,
    /** The page the sign-in shows, once the tool gave it, with its code when it has one. */
    page: (withCode = false) =>
      new Promise<ProviderSignInPage>((resolve) => {
        const last = () => {
          const page = pages.at(-1);
          if (page && (!withCode || page.code !== null)) resolve(page);
        };
        heard = last;
        last();
      }),
    read: (file: string) => readFileSync(join(bin, file), "utf8"),
    left: () => readdirSync(runsDir),
  };
}

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

/** Waits for the system to take back a program it ended, a moment after its parent has gone. */
async function gone(pids: readonly number[]) {
  for (const last = Date.now() + 5000; pids.some(alive);) {
    if (Date.now() > last) return false;
    await new Promise((done) => setImmediate(done));
  }
  return true;
}

void test("Claude Code's own page is opened by ApplyCalm, and the one that gives a code is not", async () => {
  const { signIns, page, opened, cue, read, left } = computer("claude", "claude");
  const asked = signIns.run({ provider: "claude", method: "console" });
  assert.deepEqual(await page(), {
    provider: "claude",
    site: "claude.com",
    code: null,
    opened: true,
  });
  assert.equal(opened.length, 1);
  assert.match(opened[0] ?? "", /redirect_uri=http%3A%2F%2Flocalhost/u);
  assert.equal(signIns.link("claude"), opened[0]);
  assert.match(read("calls"), /\["claude","auth","login","--console"\]/u);
  const env = JSON.parse(read("sign-in-env"));
  assert.equal(env.OPENAI_API_KEY, undefined);
  // Nothing says that Claude Code takes a browser whose path holds a space.
  assert.doesNotMatch(env.BROWSER, /\s/u);
  cue("let-in");
  assert.equal(await asked, "signedIn");
  assert.equal(signIns.link("claude"), undefined);
  assert.deepEqual(left(), []);
  assert.equal(existsSync(dirname(dirname(env.BROWSER))), false);
});

void test("Grok Build's code and site reach the page, and the tool opens its page itself", async () => {
  const { signIns, page, opened, cue } = computer("grok", "grok");
  const asked = signIns.run({ provider: "grok" });
  assert.equal(signIns.run({ provider: "grok" }), asked);
  const shown = await page(true);
  assert.deepEqual(shown, {
    provider: "grok",
    site: "accounts.x.ai",
    code: "ABCD-1234",
    opened: null,
  });
  assert.deepEqual(opened, []);
  assert.equal(signIns.link("grok"), "https://accounts.x.ai/oauth2/device");
  cue("let-in");
  assert.equal(await asked, "signedIn");
});

void test("the link and the code stay while the tool prints far more than it keeps", async () => {
  const { signIns, page, pages, cue } = computer("spinner", "grok");
  cue("spinner");
  const asked = signIns.run({ provider: "grok" });
  await page(true);
  cue("let-in");
  assert.equal(await asked, "signedIn");
  assert.ok(pages.every(({ site }) => site === "accounts.x.ai"));
  assert.equal(pages.at(-1)?.code, "ABCD-1234");
});

void test("a page of another site handed to the browser leaves the vendor's own", async () => {
  const { signIns, page, pages, cue } = computer("strange", "claude");
  cue("strange-page");
  const asked = signIns.run({ provider: "claude" });
  await page();
  cue("let-in");
  assert.equal(await asked, "signedIn");
  assert.deepEqual(
    pages.map(({ site }) => site),
    ["claude.com"],
  );
});

void test("Antigravity and Kiro sign in with their own page", async () => {
  for (const [tool, site] of [
    ["antigravity", "accounts.google.com"],
    ["kiro", "app.kiro.dev"],
  ] as const) {
    const { signIns, page, cue } = computer(tool, tool);
    const asked = signIns.run({ provider: tool });
    assert.equal((await page()).site, site);
    cue("let-in");
    assert.equal(await asked, "signedIn");
  }
});

void test("Cancel ends the tool and what it started, and a new sign-in follows it", async () => {
  const { signIns, page, pages, cue, read, left } = computer("cancel", "kiro");
  const asked = signIns.run({ provider: "kiro" });
  await page();
  const pids: number[] = JSON.parse(read("sign-in-pids"));
  signIns.cancel("kiro");
  assert.equal(signIns.link("kiro"), undefined);
  pages.length = 0;
  const again = signIns.run({ provider: "kiro" });
  assert.equal(await asked, "cancelled");
  assert.equal(await gone(pids), true);
  await page();
  cue("let-in");
  assert.equal(await again, "signedIn");
  assert.deepEqual(left(), []);
});

void test("a tool that ignores the request to stop is ended all the same", async () => {
  const { signIns, page, cue, read } = computer("stubborn", "grok", { stopMs: 200 });
  cue("stubborn");
  const asked = signIns.run({ provider: "grok" });
  await page();
  signIns.cancel("grok");
  assert.equal(await asked, "cancelled");
  assert.equal(await gone(JSON.parse(read("sign-in-pids"))), true);
});

void test("a sign-in nobody finishes ends by itself", async () => {
  const { signIns, bin, read } = computer("expired", "kiro", { limitMs: 1_500 });
  const asked = signIns.run({ provider: "kiro" });
  await waitForCue(bin, "sign-in-pids", CUE_MS);
  assert.equal(await asked, "expired");
  assert.equal(await gone(JSON.parse(read("sign-in-pids"))), true);
});

void test("a sign-in counts only once the tool answers for the account", async () => {
  const refused = computer("refused", "grok");
  refused.cue("refuse-sign-in");
  assert.equal(await refused.signIns.run({ provider: "grok" }), "failed");
  const half = computer("half", "kiro");
  half.cue("half-in");
  half.cue("let-in");
  assert.equal(await half.signIns.run({ provider: "kiro" }), "failed");
  // Nobody is signed in still, so the line goes on waiting.
  assert.deepEqual(half.changed, ["kiro unchecked"]);
  const unlisted = computer("unlisted", "grok");
  writeFileSync(join(unlisted.bin, "models"), "");
  unlisted.cue("let-in");
  assert.equal(await unlisted.signIns.run({ provider: "grok" }), "unconfirmed");
  // The tool itself said that it worked, and one application then finds out.
  assert.deepEqual(unlisted.changed, ["grok unchecked", "grok confirmed"]);
  const missing = computer("missing", "kiro");
  assert.equal(await missing.signIns.run({ provider: "grok" }), "missing");
});

void test("a sign-in is checked with the tool it began with, whatever is saved meanwhile", async () => {
  const { signIns, page, cue, moveTool } = computer("moved", "grok");
  const asked = signIns.run({ provider: "grok" });
  await page();
  moveTool();
  cue("let-in");
  assert.equal(await asked, "signedIn");
  assert.equal(await signIns.run({ provider: "grok" }), "missing");
});

void test("a closed window ends the sign-in it started", async () => {
  const { signIns, page, closed, read, cue } = computer("closed", "antigravity");
  cue("stubborn");
  const asked = signIns.run({ provider: "antigravity" });
  await page();
  closed.abort(CLOSED);
  assert.equal(await asked, "failed");
  assert.equal(await gone(JSON.parse(read("sign-in-pids"))), true);
});

void test("signing out is refused while the tool works, and is checked with the tool", async () => {
  const { signIns, runs, cue, read, page, pages, changed } = computer("out", "claude");
  cue("let-in");
  assert.equal(await signIns.run({ provider: "claude" }), "signedIn");
  // The limits of the account before go once the tool answers for the new one.
  const signedIn = ["claude unchecked", "claude confirmed"];
  assert.deepEqual(changed, signedIn);
  const turn = Promise.withResolvers<string>();
  const harness = runs.counting("claude", {
    runTurn: () => Effect.promise(() => turn.promise),
    runSearch: () => Effect.succeed("completed"),
  });
  const working = Effect.runPromise(
    harness.runSearch({
      cwd: "",
      prompt: "",
      compactPrompt: "",
      task: "",
      found: async () => {},
    }),
  );
  assert.equal(await working, "completed");
  assert.equal(runs.busy("claude"), false);
  const busy = Effect.runPromise(
    harness.runTurn({
      cwd: "",
      prompt: "",
      compactPrompt: "",
      task: "",
      server: { url: "", authorization: "", toolTimeoutSec: 1 },
    }),
  );
  assert.equal(await signIns.signOut("claude"), "busy");
  assert.deepEqual(changed, signedIn);
  turn.resolve("completed");
  await busy;
  cue("keep-account");
  assert.equal(await signIns.signOut("claude"), "failed");
  rmSync(join(root, "out", "bin", "keep-account"));
  assert.equal(await signIns.signOut("claude"), "signedOut");
  assert.deepEqual(changed, [...signedIn, "claude signedOut", "claude signedOut"]);
  assert.match(read("calls"), /\["claude","auth","logout"\]/u);
  pages.length = 0;
  const again = signIns.run({ provider: "claude" });
  await page();
  assert.equal(await signIns.signOut("claude"), "busy");
  signIns.cancel("claude");
  assert.equal(await again, "cancelled");
  assert.equal(changed.length, 4, "a sign-in nobody finished leaves the account as it is");
});

const TURN = {
  cwd: "",
  prompt: "",
  compactPrompt: "",
  task: "",
  server: { url: "", authorization: "", toolTimeoutSec: 1 },
};

void test("a turn asked for during a sign-out starts once the tool has signed out", async () => {
  const { signIns, runs, bin } = computer("race", "claude");
  rmSync(join(bin, "claude-signed-out"));
  const seen: boolean[] = [];
  const harness = runs.counting("claude", {
    runTurn: () =>
      Effect.sync(() => (seen.push(existsSync(join(bin, "claude-signed-out"))), "ended")),
    runSearch: () => Effect.succeed("ended"),
  });
  const leaving = signIns.signOut("claude");
  const turn = Effect.runPromise(harness.runTurn(TURN));
  assert.equal(await signIns.signOut("claude"), "busy");
  assert.equal(await leaving, "signedOut");
  assert.equal(await turn, "ended");
  assert.deepEqual(seen, [true]);
  assert.equal(runs.busy("claude"), false);
});

void test("a turn that waits for a sign-out can be stopped", async () => {
  const runs = runCounts();
  const out = Promise.withResolvers<string>();
  const leaving = runs.whileIdle("grok", () => out.promise);
  let started = false;
  const harness = runs.counting("grok", {
    runTurn: () => Effect.sync(() => ((started = true), "ended")),
    runSearch: () => Effect.succeed("ended"),
  });
  const stop = new AbortController();
  const turn = Effect.runPromise(harness.runTurn(TURN), { signal: stop.signal });
  stop.abort();
  await assert.rejects(turn);
  out.resolve("done");
  assert.equal(await leaving, "done");
  assert.equal(started, false);
});

void test("the app's quit waits until the tool is gone and its folder with it", async () => {
  const { signIns, page, closed, read, left, cue } = computer("quit", "claude");
  cue("stubborn");
  const asked = signIns.run({ provider: "claude" });
  await page();
  assert.equal(left().length, 1);
  closed.abort(CLOSED);
  await signIns.quit();
  assert.deepEqual(left(), []);
  assert.equal(await gone(JSON.parse(read("sign-in-pids"))), true);
  assert.equal(await asked, "failed");
  assert.equal(await signIns.run({ provider: "claude" }), "failed");
  assert.equal(await signIns.signOut("claude"), "failed");
});

void test("the app's quit lets a sign-out finish, and ends one that takes too long", async () => {
  for (const finishes of [true, false]) {
    const { signIns, bin, closed, cue, left } = computer(`quit-out-${finishes}`, "claude");
    rmSync(join(bin, "claude-signed-out"));
    cue("slow-sign-out");
    const leaving = signIns.signOut("claude");
    await waitForCue(bin, "sign-out-pid", CUE_MS);
    closed.abort(CLOSED);
    const quit = signIns.quit(finishes ? undefined : 50);
    if (finishes) cue("sign-out-now");
    await quit;
    await leaving;
    assert.equal(existsSync(join(bin, "claude-signed-out")), finishes);
    assert.equal(await gone([Number(readFileSync(join(bin, "sign-out-pid"), "utf8"))]), true);
    assert.deepEqual(left(), []);
  }
});

void test("the app's quit leaves a check of the models that takes too long", async () => {
  const { signIns, left, bin, cue, page, read } = computer("quit-check", "grok");
  const asked = signIns.run({ provider: "grok" });
  const failed = assert.rejects(asked);
  await page(true);
  cue("slow-models");
  cue("let-in");
  await waitForCue(bin, "models-pid", CUE_MS);
  await signIns.quit(50);
  await failed;
  assert.deepEqual(left(), []);
  assert.equal(await gone([Number(read("models-pid"))]), true);
});

void test("a start removes the folders of turns and sign-ins an earlier one left, and no other", async () => {
  const { runsDir, left } = computer("left", "claude");
  for (const name of ["sign-in-aB3xYz", "job-aB3xYz", "import-aB3xYz", "sign-in-work", "job-work"])
    mkdirSync(join(runsDir, name));
  writeFileSync(join(runsDir, "sign-in-aB3xYz", "link"), "https://claude.com/sample\n");
  assert.equal(await runsFolder(dirname(runsDir)), runsDir);
  // A folder the person named, such as a Codex home, is theirs.
  assert.deepEqual(left().toSorted(), ["import-aB3xYz", "job-work", "sign-in-work"]);
});
