// Records a session with the Codex installed on this machine, for the client's tests. A person
// runs it by hand: bun packages/harness-bridge/scripts/record.ts. Codex runs from a stand-in home
// inside the repository, so the person's own ~/.codex is never read, and no model is called.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { join } from "node:path";
import { Effect, Schema, Stream } from "effect";
import { CLIENT_INFO, type CodexClient, initialize, makeCodexClient } from "../src/codex/client.ts";
import { startCodex } from "../src/codex/process.ts";

// The version whose lockdown was probed (ARCHITECTURE §3.2). Another one is refused.
const PINNED = "codex-cli 0.172.0";
const bridge = join(import.meta.dirname, "..");
const home = join(bridge, "tests", "runs", "codex-home");
const fixtures = join(bridge, "tests", "fixtures", "codex");

rmSync(home, { recursive: true, force: true });
mkdirSync(join(home, ".codex"), { recursive: true });
const env = {
  PATH: process.env["PATH"] ?? "",
  HOME: home,
  CODEX_HOME: join(home, ".codex"),
  TMPDIR: process.env["TMPDIR"] ?? "/tmp",
  LANG: "en_US.UTF-8",
  GIT_CEILING_DIRECTORIES: home,
};
const version = spawnSync("codex", ["--version"], { env, encoding: "utf8" }).stdout.trim();
if (version !== PINNED)
  throw new Error(`Found ${version || "no Codex"}, where ${PINNED} is pinned`);

type From = "applycalm" | "codex";

// Where the repository sits, the machine's name and Codex's id for this home say who recorded it.
const madeUp = (): [string, string][] => [
  [home, "/stand-in/home"],
  [hostname(), "stand-in-machine"],
  [
    readFileSync(join(home, ".codex", "installation_id"), "utf8").trim(),
    "00000000-0000-4000-8000-000000000000",
  ],
];

const writeSession = (name: string, lines: readonly { from: From; line: string }[]) => {
  const replacements = madeUp();
  const recording = lines.map(({ from, line }) => {
    const plain = replacements.reduce(
      (text, [real, standIn]) => text.split(real).join(standIn),
      line,
    );
    const message: unknown = JSON.parse(plain);
    return JSON.stringify({ from, message });
  });
  const who = userInfo().username.toLowerCase();
  if (recording.some((line) => line.toLowerCase().includes(who)))
    throw new Error("The recording still names the account that made it. Nothing was written.");
  const file = join(fixtures, `${name}.jsonl`);
  writeFileSync(file, `${recording.join("\n")}\n`);
  console.log(`Recorded ${recording.length} messages from ${version} in ${file}`);
};

/** Runs `body` with a client on a fresh app server, and writes what went each way to `name`. */
const record = async (
  name: string,
  body: (client: CodexClient) => Effect.Effect<unknown, unknown>,
) => {
  const lines: { from: From; line: string }[] = [];
  const note = (from: From, line: string) => Effect.sync(() => lines.push({ from, line }));
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const transport = yield* startCodex({ program: "codex", cwd: home, env });
        const client = yield* makeCodexClient({
          send: (line) => Effect.andThen(note("applycalm", line), transport.send(line)),
          lines: Stream.tap(transport.lines, (line) => note("codex", line)),
        });
        yield* body(client);
      }),
    ),
  );
  writeSession(name, lines);
};

await record("handshake", (client) => initialize(client, CLIENT_INFO));
await record("unknown-method", (client) =>
  initialize(client, CLIENT_INFO).pipe(
    Effect.andThen(Effect.flip(client.request("applycalm/no-such-method", {}, Schema.Unknown))),
  ),
);
