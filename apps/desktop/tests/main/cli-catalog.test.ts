// Which providers' tools are on this computer and the models each lists, on stand-ins for the tools.
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { waitForCue } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { cliCatalog, type CliServices } from "../../src/main/cli-catalog.ts";
import { knownProviders } from "../../src/main/known-providers.ts";
import { searchRoots } from "../../src/main/provider-find.ts";
import { toolsOf } from "./tools-of.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-cli-catalog-"));
after(() => rmSync(root, { recursive: true, force: true }));

function computer(name: string) {
  const folder = join(root, name);
  const bin = join(folder, "bin");
  const runsDir = join(folder, "runs");
  mkdirSync(bin, { recursive: true });
  mkdirSync(runsDir);
  const services: CliServices = {
    searchRoots: searchRoots({ path: "", home: "", providerRoot: folder, platform: "darwin" }),
    tools: toolsOf({ PATH: process.env["PATH"] ?? "" }),
    runsDir,
  };
  return {
    bin,
    services,
    /** How often the tool was asked for its models. */
    calls: () =>
      readFileSync(join(bin, "calls"), "utf8")
        .split("\n")
        .filter((line) => line.includes('"models"')).length,
  };
}

void test("a list of models is asked for once, kept five minutes and asked again on request", async () => {
  const { bin, services, calls } = computer("kept");
  plantCli(bin, "grok");
  let time = 0;
  const catalogs = cliCatalog(() => time);
  const { signal } = new AbortController();
  const read = (fresh = false) =>
    catalogs.read(services, signal, fresh ? { provider: "grok", fresh } : { provider: "grok" });
  assert.deepEqual(catalogs.found(services, { language: "en", appearance: "system" }), ["grok"]);
  assert.equal(catalogs.listed("grok/grok-two"), false);
  const [first, second] = await Promise.all([read(), read()]);
  assert.equal(first, second);
  assert.deepEqual(
    first.models.map(({ id }) => id),
    ["grok/grok-one", "grok/grok-two"],
  );
  assert.equal(catalogs.listed("grok/grok-two"), true);
  assert.equal(catalogs.listed("grok/other"), false);
  assert.deepEqual(catalogs.levels("grok/grok-one"), ["high", "low"]);
  assert.deepEqual(catalogs.levels("grok/grok-two"), []);
  assert.equal(catalogs.levels("claude/opus"), undefined);
  time = 4 * 60_000;
  await read();
  assert.equal(calls(), 1);
  await read(true);
  assert.equal(calls(), 2);
  time = 10 * 60_000;
  await read();
  assert.equal(calls(), 3);
});

void test("a model ApplyCalm cannot name is left out, and a list with no other is a failed one", async () => {
  const { bin, services } = computer("odd");
  plantCli(bin, "grok");
  const { signal } = new AbortController();
  const read = async (models: string) => {
    writeFileSync(join(bin, "models"), models);
    const { state, models: listed } = await cliCatalog().read(services, signal, {
      provider: "grok",
    });
    return [state, ...listed.map(({ id }) => id)];
  };
  assert.deepEqual(await read("  - ~odd\n  * grok-one\n"), ["models", "grok/grok-one"]);
  assert.deepEqual(await read("  - ~odd\n"), ["failed"]);
});

void test("a tool that is missing or signed out says which, and is asked again next time", async () => {
  const { bin, services, calls } = computer("out");
  const catalogs = cliCatalog();
  const { signal } = new AbortController();
  const read = () => catalogs.read(services, signal, { provider: "grok" });
  assert.deepEqual(await read(), { state: "missing", models: [] });
  plantCli(bin, "grok");
  writeFileSync(join(bin, "signed-out"), "");
  assert.deepEqual(await read(), { state: "signedOut", models: [] });
  rmSync(join(bin, "signed-out"));
  assert.equal((await read()).state, "models");
  assert.equal(calls(), 2);
});

void test("a new check starts after one already under way, whose answer may be older", async () => {
  const { bin, services } = computer("under-way");
  const tool = join(bin, "tool");
  mkdirSync(tool);
  const file = (name: string) => JSON.stringify(join(bin, name));
  // Each list waits for the test, and notes when it starts and when it is over.
  writeFileSync(
    join(bin, "grok"),
    `#!/bin/sh
[ "$1" = models ] || exec ${JSON.stringify(plantCli(tool, "grok"))} "$@"
echo starts >> ${file("lists")}
while [ ! -e ${file("go")} ]; do sleep 0.1; done
${JSON.stringify(join(tool, "grok"))} "$@"
echo over >> ${file("lists")}
`,
    { mode: 0o755 },
  );
  const catalogs = cliCatalog();
  const { signal } = new AbortController();
  const first = catalogs.read(services, signal, { provider: "grok" });
  await waitForCue(bin, "lists", 10_000);
  const again = [1, 2].map(() =>
    catalogs.read(services, signal, { provider: "grok", fresh: true }),
  );
  writeFileSync(join(bin, "go"), "");
  const [old, ...anew] = await Promise.all([first, ...again]);
  const lists = readFileSync(join(bin, "lists"), "utf8").split("\n").slice(0, -1);
  const both = "both new checks share one read, after the first";
  assert.deepEqual(lists, ["starts", "over", "starts", "over"], both);
  assert.equal(anew[0], anew[1]);
  assert.notEqual(old, anew[0]);
});

void test("a check that waited for another leaves nothing behind on the window", async () => {
  const { bin, services } = computer("listeners");
  plantCli(bin, "grok");
  const { signal } = new AbortController();
  const catalogs = cliCatalog();
  const first = catalogs.read(services, signal, { provider: "grok" });
  await Promise.all([first, catalogs.read(services, signal, { provider: "grok", fresh: true })]);
  assert.deepEqual(getEventListeners(signal, "abort"), []);
});

/** One start of the app on the computer whose tools are in `bin`. */
const startIn = (bin: string, quitting: AbortSignal) => {
  const known = knownProviders({
    file: join(bin, "known.json"),
    stampOf: () => ({ tool: null, changed: 0, size: 0, home: bin }),
    failed: (error) => assert.fail(String(error)),
    quitting,
  });
  return { known, catalogs: cliCatalog(Date.now, known) };
};

void test("a list that failed is not known at the next start, and takes the last one along", async () => {
  const { bin, services } = computer("failed");
  plantCli(bin, "grok");
  const { signal } = new AbortController();
  const { known, catalogs } = startIn(bin, signal);
  await catalogs.read(services, signal, { provider: "grok" });
  assert.equal(known.now().length, 1);
  writeFileSync(join(bin, "models"), "  - ~odd\n");
  const { state } = await catalogs.read(services, signal, { provider: "grok", fresh: true });
  assert.equal(state, "failed");
  assert.deepEqual(known.now(), []);
  assert.deepEqual(startIn(bin, signal).known.now(), []);
});

void test("the next start lists the models the last one read, and asks the tool anew", async () => {
  const { bin, services, calls } = computer("restart");
  plantCli(bin, "grok");
  const { signal } = new AbortController();
  const start = () => startIn(bin, signal);
  const catalog = await start().catalogs.read(services, signal, { provider: "grok" });
  const { known, catalogs } = start();
  assert.deepEqual(known.now(), [{ kind: "cli", provider: "grok", catalog }]);
  // The page lists these from its first frame, so a pick from them holds.
  assert.equal(catalogs.listed("grok/grok-two"), true);
  assert.deepEqual(catalogs.levels("grok/grok-one"), ["high", "low"]);
  writeFileSync(join(bin, "models"), "  * grok-three\n");
  await catalogs.read(services, signal, { provider: "grok" });
  assert.equal(calls(), 2);
  assert.equal(catalogs.listed("grok/grok-two"), false);
});
