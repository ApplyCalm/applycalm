// Signing in to a provider's own tool and out of it, on stand-ins for the tools that open no page.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { watch, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Effect } from "effect";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { cliCatalog } from "../../src/main/cli-catalog.ts";
import { runCounts } from "../../src/main/cli-runs.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { providerSignIns } from "../../src/main/provider-sign-ins.ts";
import { CLOSED } from "../../src/main/vendor-sign-in.ts";
import type { ProviderSignInPage } from "../../src/shared/providers.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-provider-sign-ins-"));
after(() => rmSync(root, { recursive: true, force: true }));

const COMMANDS = { claude: "claude", antigravity: "agy", grok: "grok", kiro: "kiro-cli" };

function computer(name: string, tool: CliProvider, limitMs?: number) {
  const folder = join(root, name);
  const bin = join(folder, "bin");
  const runsDir = join(folder, "runs");
  mkdirSync(bin, { recursive: true });
  mkdirSync(runsDir);
  plantCli(bin, tool, COMMANDS[tool]);
  const cue = (file: string) => writeFileSync(join(bin, file), "");
  cue(`${tool}-signed-out`);
  const pages: ProviderSignInPage[] = [];
  const opened: string[] = [];
  const closed = new AbortController();
  const runs = runCounts();
  let heard: (() => void) | undefined;
  const signIns = providerSignIns({
    searchRoots: searchRoots({ path: "", home: "", providerRoot: folder, platform: "darwin" }),
    codexEnv: { PATH: process.env["PATH"] ?? "", OPENAI_API_KEY: "sample" },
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
    ...(limitMs === undefined ? {} : { limitMs }),
  });
  return {
    bin,
    cue,
    pages,
    opened,
    closed,
    runs,
    signIns,
    /** The page the sign-in shows, once the tool gave it. */
    page: () =>
      new Promise<ProviderSignInPage>((resolve) => {
        const last = () => {
          const page = pages.at(-1);
          if (page) resolve(page);
        };
        heard = last;
        last();
      }),
    read: (file: string) => readFileSync(join(bin, file), "utf8"),
    left: () => readdirSync(runsDir),
  };
}

function made(folder: string, file: string) {
  return new Promise<void>((resolve) => {
    const look = () => {
      if (!existsSync(join(folder, file))) return;
      watching.close();
      resolve();
    };
    const watching = watch(folder, look);
    look();
  });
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
  assert.equal(JSON.parse(read("sign-in-env")).OPENAI_API_KEY, undefined);
  cue("let-in");
  assert.equal(await asked, "signedIn");
  assert.equal(signIns.link("claude"), undefined);
  assert.deepEqual(left(), []);
});

void test("Grok Build's code and site reach the page, and the tool opens its page itself", async () => {
  const { signIns, page, opened, cue } = computer("grok", "grok");
  const asked = signIns.run({ provider: "grok" });
  assert.equal(signIns.run({ provider: "grok" }), asked);
  const shown = await page();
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
  const { signIns, page, cue, read } = computer("stubborn", "grok");
  cue("stubborn");
  const asked = signIns.run({ provider: "grok" });
  await page();
  signIns.cancel("grok");
  assert.equal(await asked, "cancelled");
  assert.equal(await gone(JSON.parse(read("sign-in-pids"))), true);
});

void test("a sign-in nobody finishes ends by itself", async () => {
  const { signIns, bin, read } = computer("expired", "kiro", 1_500);
  const asked = signIns.run({ provider: "kiro" });
  await made(bin, "sign-in-pids");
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
  const missing = computer("missing", "kiro");
  assert.equal(await missing.signIns.run({ provider: "grok" }), "missing");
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
  const { signIns, runs, cue, read, page, pages } = computer("out", "claude");
  cue("let-in");
  assert.equal(await signIns.run({ provider: "claude" }), "signedIn");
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
  turn.resolve("completed");
  await busy;
  cue("keep-account");
  assert.equal(await signIns.signOut("claude"), "failed");
  rmSync(join(root, "out", "bin", "keep-account"));
  assert.equal(await signIns.signOut("claude"), "signedOut");
  assert.match(read("calls"), /\["claude","auth","logout"\]/u);
  pages.length = 0;
  const again = signIns.run({ provider: "claude" });
  await page();
  assert.equal(await signIns.signOut("claude"), "busy");
  signIns.cancel("claude");
  assert.equal(await again, "cancelled");
});
