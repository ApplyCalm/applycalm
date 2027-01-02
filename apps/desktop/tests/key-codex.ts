#!/usr/bin/env bun
// The test Codex marks a successful login in the selected home so a fresh process can read it.
import {
  appendFileSync,
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { setImmediate } from "node:timers/promises";
import { Schema } from "effect";

const key = "made-up-key-0001";
const home = process.env["CODEX_HOME"];
const plain = home !== undefined && existsSync(join(home, "plain-model"));
const model = home && existsSync(join(home, "long-model")) ? "x".repeat(201) : "plain";
const readModels = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Array(
      Schema.Struct({
        model: Schema.String,
        displayName: Schema.String,
        isDefault: Schema.Boolean,
      }),
    ),
  ),
);
/** The models the test names in the home, or the one plain model. */
const models = (() => {
  if (home !== undefined && existsSync(join(home, "test-models")))
    return readModels(readFileSync(join(home, "test-models"), "utf8"));
  return plain ? [{ model, displayName: "Plain", isDefault: true }] : [];
})();
// Beside the home, a sign-in stays removable when the home takes no new file, as on Windows.
const outside = home !== undefined && existsSync(join(home, "login-outside"));
const marker =
  home === undefined ? undefined : outside ? `${home}.test-login` : join(home, "test-login");
const request = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optionalKey(Schema.Number),
      method: Schema.String,
      params: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
// Who the account is, as Codex tells it beside its type. The test names them, or leaves them out.
const person = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);
const personIn = (folder: string) =>
  existsSync(join(folder, "test-account"))
    ? person(readFileSync(join(folder, "test-account"), "utf8"))
    : {};
const takesKey = Schema.is(
  Schema.Struct({ type: Schema.Literal("apiKey"), apiKey: Schema.Literal(key) }),
);

/** The setting `name`, when the test keeps its value in `file` of the home. */
const setting = (name: string, file: string) =>
  home !== undefined && existsSync(join(home, file))
    ? { [name]: readFileSync(join(home, file), "utf8") }
    : {};

// Codex's sign-in store and the address of its runs, as its config names them.
const config = () => ({
  ...setting("cli_auth_credentials_store", "auth-store"),
  ...setting("openai_base_url", "runs-address"),
});

/** Takes the program `path` away. Windows lets one that runs move, and not be removed. */
function goes(path: string): void {
  if (process.platform === "win32") renameSync(path, `${path}.gone`);
  else unlinkSync(path);
}

function logout() {
  if (home === undefined || marker === undefined || existsSync(join(home, "refuse-logout")))
    return undefined;
  if (existsSync(marker)) unlinkSync(marker);
  // The person can remove Codex while it signs out, before ApplyCalm checks the folder again.
  const vanish = join(home, "vanish-on-logout");
  if (existsSync(vanish)) goes(readFileSync(vanish, "utf8"));
  if (existsSync(join(home, "lose-logout"))) return undefined;
  return {};
}

function answer(method: string, params: unknown) {
  switch (method) {
    case "initialize":
      if (home !== undefined && existsSync(join(home, "wrong-home")))
        writeFileSync(join(home, "initialized"), "");
      return {
        userAgent: "codex/0.174.0",
        codexHome:
          home === undefined
            ? join(homedir(), ".codex")
            : existsSync(join(home, "wrong-home"))
              ? "/made-up"
              : realpathSync(home),
        platformFamily: "unix",
        platformOs: "macos",
      };
    case "account/login/start":
      if (
        home !== undefined &&
        (existsSync(join(home, "wrong-home")) || existsSync(join(home, "watch-login")))
      )
        writeFileSync(join(home, "login-request"), "");
      if (marker === undefined || !takesKey(params)) return undefined;
      if (JSON.stringify([process.argv, process.env]).includes(key)) return undefined;
      writeFileSync(marker, "apiKey");
      if (home !== undefined && existsSync(join(home, "lose-reply"))) {
        writeFileSync(join(home, "fail-next-read"), "");
        return undefined;
      }
      return { type: "apiKey" };
    case "account/logout":
      return logout();
    case "account/read":
      if (home !== undefined && existsSync(join(home, "fail-next-read"))) {
        unlinkSync(join(home, "fail-next-read"));
        // The reads after this one wait, so a test can see what the page says of the failure.
        if (existsSync(join(home, "hold-later")))
          renameSync(join(home, "hold-later"), join(home, "before-read"));
        return undefined;
      }
      return {
        account:
          marker !== undefined &&
          home !== undefined &&
          !existsSync(join(home, "wrong-home")) &&
          existsSync(marker)
            ? { type: readFileSync(marker, "utf8"), ...personIn(home) }
            : null,
        requiresOpenaiAuth: !home || !existsSync(join(home, "custom-provider")),
      };
    case "config/read":
      return { config: config() };
    case "model/list":
      if (home !== undefined && existsSync(join(home, "no-models"))) return undefined;
      return { data: models };
    default:
      return undefined;
  }
}

async function hold(folder: string, cue: string, signal: string): Promise<void> {
  const wait = join(folder, cue);
  if (!existsSync(wait)) return;
  writeFileSync(join(folder, signal), "");
  while (existsSync(wait)) await setImmediate();
}

async function beforeRead(folder: string): Promise<void> {
  // Each read leaves a mark, so a test can count how often the app asked.
  if (existsSync(join(folder, "count-reads"))) appendFileSync(join(folder, "reads"), ".");
  if (existsSync(join(folder, "slow-stop")))
    process.once("SIGTERM", () => writeFileSync(join(folder, "stopping"), ""));
  const first = join(folder, "allow-first");
  if (existsSync(first)) unlinkSync(first);
  else await hold(folder, "before-read", "reading");
}

if (home && existsSync(join(home, "watch-start"))) writeFileSync(join(home, "started"), "");
if (process.argv[2] === "--version") console.log("codex-cli 0.174.0");
else if (process.argv[2] === "debug") {
  if (home && existsSync(join(home, "watch-catalog")))
    writeFileSync(join(home, "read-catalog"), "");
  if (home && existsSync(join(home, "fail-catalog"))) process.exit(1);
  console.log(JSON.stringify({ models: models.map((each) => ({ slug: each.model })) }));
} else {
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = request(line);
    if (id === undefined) continue;
    if (method === "initialize" && home && existsSync(join(home, "hold-init"))) {
      writeFileSync(join(home, "initializing"), "");
      continue;
    }
    if (method === "account/login/start" && home !== undefined)
      await hold(home, "before-save", "saving");
    if (method === "account/read" && home !== undefined) await beforeRead(home);
    const result = answer(method, params);
    if (method === "account/login/start" && home !== undefined)
      await hold(home, "after-save", "saved");
    // The account is on disk, but the app can still cancel before receiving the reply.
    if (
      method === "account/login/start" &&
      home !== undefined &&
      existsSync(join(home, "hold-reply"))
    )
      continue;
    const error = { code: -32600, message: JSON.stringify(params) };
    console.log(JSON.stringify(result === undefined ? { id, error } : { id, result }));
  }
}
