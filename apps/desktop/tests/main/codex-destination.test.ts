// Where the Codex of an account sends its runs, asked of a stand-in for Codex in a real process.
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CodexNotFound } from "@applycalm/harness-bridge/codex/probe";
import { KEY_CODEX } from "../key-codex-program.ts";
import { codexDestination } from "../../src/main/codex-destination.ts";
import { codexSessions, UnusableHome } from "../../src/main/codex-sessions.ts";
import { toolsOf } from "./tools-of.ts";

const CODEX = KEY_CODEX;

/** The services of an app whose own Codex is the stand-in at `codexPath`, in the folder `home`. */
function servicesIn(root: string, home: string, codexPath: string) {
  const settings = () => ({ language: "en", appearance: "system", codexPath }) as const;
  return {
    data: root,
    runsDir: join(root, "runs"),
    quitting: new AbortController().signal,
    tools: toolsOf({ PATH: process.env["PATH"] ?? "", CODEX_HOME: home }, settings),
    searchRoots: { pathDirs: [], home: root, appDirs: [], platform: process.platform },
    settings,
    signIns: { sessions: codexSessions() },
  };
}

void test(
  "the place a Codex sends its runs is read from it each time, and the read leaves no folder",
  { timeout: 20_000 },
  async ({ signal }) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-destination-")));
    const home = join(root, "codex");
    mkdirSync(home);
    try {
      const services = servicesIn(root, home, CODEX);
      const own = await codexDestination(services, null, signal);
      assert.deepEqual([own.name, own.address], [null, null]);
      writeFileSync(join(home, "runs-address"), "https://llm.made-up.example/v1");
      const moved = await codexDestination(services, null, signal);
      assert.equal(moved.address, "https://llm.made-up.example");
      assert.deepEqual(readdirSync(services.runsDir), []);
      await assert.rejects(
        codexDestination(servicesIn(root, home, ""), null, signal),
        CodexNotFound,
      );
      const gone = servicesIn(root, join(root, "gone"), CODEX);
      await assert.rejects(codexDestination(gone, null, signal), UnusableHome);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
);

/** Runs `body` in a folder of its own, which goes after it. */
async function inRoot(body: (root: string) => Promise<void>) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-destination-")));
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** The services of an app with the account `work` alone, whose Codex folder is `home`. */
function namedIn(root: string, home: string) {
  const services = servicesIn(root, join(root, "codex"), CODEX);
  const settings = { ...services.settings(), codexAccounts: [{ id: "work", name: "Work", home }] };
  return { ...services, settings: () => settings };
}

void test(
  "a default Codex folder that is not made yet is read without one, and a named one is refused",
  { timeout: 20_000 },
  ({ signal }) =>
    inRoot(async (root) => {
      const env = { PATH: process.env["PATH"] ?? "", HOME: root };
      const services = servicesIn(root, "", CODEX);
      const fresh = { ...services, tools: toolsOf(env, services.settings) };
      const own = await codexDestination(fresh, null, signal);
      assert.deepEqual([own.name, own.address], [null, null]);
      assert.equal(existsSync(join(root, ".codex")), false, "the read made no folder");
      const gone = namedIn(root, join(root, "gone"));
      await assert.rejects(codexDestination(gone, "work", signal), UnusableHome);
    }),
);

void test(
  "an account's folder that becomes a link to another one between the two checks is refused",
  { timeout: 20_000 },
  ({ signal }) =>
    inRoot(async (root) => {
      // Codex's folders live outside the data folder.
      const data = join(root, "data");
      const [chosen, other] = [join(root, "chosen"), join(root, "other")];
      for (const folder of [data, chosen, other]) mkdirSync(folder, { mode: 0o700 });
      const named = namedIn(data, chosen);
      assert.equal((await codexDestination(named, "work", signal)).address, null);
      const swap = () => {
        renameSync(chosen, join(root, "aside"));
        symlinkSync(other, chosen, "junction");
      };
      // The environment is copied right after the first check.
      const env = {
        get PATH() {
          if (!existsSync(join(root, "aside"))) swap();
          return process.env["PATH"] ?? "";
        },
      };
      await assert.rejects(
        codexDestination({ ...named, tools: toolsOf(env, named.settings) }, "work", signal),
        UnusableHome,
      );
    }),
);
