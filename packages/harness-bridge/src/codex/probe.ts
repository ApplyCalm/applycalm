// What ApplyCalm reads of the person's Codex before a locked run, as T3 Code's provider probe
// does: that Codex runs, that it is signed in, and the model it runs (ARCHITECTURE §3.4).
// The probe accepts any Codex version (owner, 2026-12-06) and starts no thread.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Data, Effect, PubSub, Redacted, Schema } from "effect";
import { CLIENT_INFO, type CodexClient, type CodexEvent, CodexGone, initialize } from "./client.ts";
import { AccountAnswer } from "./provider.ts";
import { checkPictures } from "./traits.ts";

/** No Codex program ran from the PATH or path the run gives it. */
export class CodexNotFound extends Data.TaggedError("CodexNotFound")<{
  readonly message: string;
}> {}

/**
 * The person's Codex has no sign-in, so a run could not reach a model. `inFile` says Codex reads
 * its sign-in from auth.json in its folder, where a file it can't open reads as no sign-in.
 */
export class CodexSignedOut extends Data.TaggedError("CodexSignedOut")<{
  readonly inFile: boolean;
}> {}

/** Neither the person's config nor Codex's own list names a model to run. */
export class NoModel extends Data.TaggedError("NoModel")<{}> {}

/** Codex answered the sign-out request but still reports an account in this home. */
export class CodexStillSignedIn extends Data.TaggedError("CodexStillSignedIn")<{}> {}

/** Reads the version label from `codex --version`, such as `codex-cli 0.174.0` -> `0.174.0`. */
export const parseCodexVersion = (printed: string): string =>
  printed.trim().replace(/^codex-cli(?:\s+|$)/i, "");

// How long `codex --version` may take, on the run's clock. A stopped run stops the command too.
const VERSION_MS = 5000;

/** Runs `codex --version` and accepts any installed version. Fails only if Codex cannot run. */
export const codexInstalled = (program: string, env: Readonly<Record<string, string>>) =>
  Effect.tryPromise({
    try: (signal) => promisify(execFile)(program, ["--version"], { env, signal }),
    catch: (error) => new CodexNotFound({ message: String(error) }),
  }).pipe(
    Effect.timeoutOrElse({
      duration: VERSION_MS,
      orElse: () =>
        Effect.fail(
          new CodexNotFound({ message: `No answer to --version in ${String(VERSION_MS)} ms` }),
        ),
    }),
    Effect.map((printed) => parseCodexVersion(printed.stdout)),
  );

// The same answer with who the account is, read only once the person asked to see it. Any other
// shape of either counts as Codex giving none.
const AccountDetails = Schema.Struct({
  account: Schema.NullOr(
    Schema.Struct({
      type: Schema.String,
      email: Schema.optionalKey(Schema.Unknown),
      planType: Schema.optionalKey(Schema.Unknown),
    }),
  ),
  requiresOpenaiAuth: Schema.Boolean,
});
const ModelConfig = Schema.Struct({
  config: Schema.Struct({
    model: Schema.optionalKey(Schema.NullOr(Schema.String)),
    // Read as anything, so a Codex that writes these another way still inspects.
    model_reasoning_effort: Schema.optionalKey(Schema.Unknown),
    service_tier: Schema.optionalKey(Schema.Unknown),
  }),
});
// Codex's `cli_auth_credentials_store`: "file", its default, or "keyring", "auto" or "ephemeral".
const StoreConfig = Schema.Struct({
  config: Schema.Struct({ cli_auth_credentials_store: Schema.optionalKey(Schema.Unknown) }),
});

/**
 * Whether Codex reads its sign-in from auth.json in its folder: in "file" mode, or in "auto" mode
 * once its keyring holds none, as when it says signed out. A Codex that won't say names no file.
 */
const signInInFile = (client: CodexClient, cwd: string) =>
  client.request("config/read", { cwd, includeLayers: false }, StoreConfig).pipe(
    Effect.map(({ config }) => {
      const store = config.cli_auth_credentials_store;
      return store === undefined || store === null || store === "file" || store === "auto";
    }),
    // Codex's sign-out stands, read before, so a refused or garbled store names no file.
    Effect.catchTag("CodexRefused", () => Effect.succeed(false)),
    Effect.catchTag("SchemaError", () => Effect.succeed(false)),
  );
const textOrNull = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);
// One line, and no longer than an address may be, as the harness is an untrusted caller.
const lineOrNull = (value: unknown) => {
  const text = textOrNull(value);
  return text !== null && text.length <= 254 && /^[^\p{C}\p{Zl}\p{Zp}]+$/u.test(text) ? text : null;
};
const ModelList = Schema.Struct({
  nextCursor: Schema.optionalKey(Schema.NullOr(Schema.String)),
  data: Schema.Array(
    Schema.Struct({
      model: Schema.String,
      displayName: Schema.optionalKey(Schema.String),
      hidden: Schema.optionalKey(Schema.Boolean),
      inputModalities: Schema.optionalKey(Schema.Unknown),
      isDefault: Schema.Boolean,
    }),
  ),
});

/** One model reported by Codex's `model/list` RPC. */
export interface CodexModelOption {
  readonly id: string;
  readonly displayName: string;
  readonly isDefault: boolean;
}

/** Live sign-in status, configured model, and selectable models read from Codex app-server. */
export interface CodexInspection {
  readonly signedIn: boolean;
  readonly accountKind: string | null;
  readonly configuredModel: string | null;
  /** The reasoning effort and speed the person's Codex config names, which a run uses unless told. */
  readonly configuredEffort: string | null;
  readonly configuredServiceTier: string | null;
  readonly models: readonly CodexModelOption[];
  /** Read only when signed out: whether Codex reads its sign-in from auth.json in its folder. */
  readonly signInInFile?: boolean;
  /** Who is signed in, read only when asked for. Codex gives neither for an API key. */
  readonly details?: { readonly email: string | null; readonly plan: string | null };
}

/** What Settings asks of a check beside the sign-in and the models. */
export interface InspectOptions {
  readonly expectedHome?: string | undefined;
  /** The person asked to see the account's email and plan. */
  readonly details?: boolean | undefined;
}

type ListedModel = (typeof ModelList.Type)["data"][number];
// A server can keep sending fresh cursors without ever reaching the requested model.
const MAX_MODEL_PAGES = 100;

// The picker needs every page. A turn can stop as soon as it finds its model.
const readModels = (client: CodexClient, named?: string | null) =>
  Effect.gen(function* () {
    const options = named == null ? {} : { includeHidden: true };
    const models: ListedModel[] = [];
    const seen = new Set<string>();
    let params: { includeHidden?: boolean; cursor?: string } = options;
    while (seen.size < MAX_MODEL_PAGES) {
      const listed = yield* client
        .request("model/list", params, ModelList)
        .pipe(
          Effect.catchTag(
            "SchemaError",
            () => new CodexGone({ message: "Unreadable model/list reply" }),
          ),
        );
      if (named === undefined) {
        for (const model of listed.data) models.push(model);
      } else {
        const entry = listed.data.find((model) =>
          named === null ? model.isDefault : model.model === named,
        );
        if (entry !== undefined) return [entry];
      }
      const cursor = listed.nextCursor;
      if (cursor == null || cursor === "" || seen.has(cursor)) return models;
      seen.add(cursor);
      params = { ...options, cursor };
    }
    return yield* new CodexGone({ message: `model/list exceeded ${MAX_MODEL_PAGES} pages` });
  });

// Own setup uses the account's list. A locked turn checks the bundled catalog it runs with.
const modelOf = (client: CodexClient, named: string | null, ownPictures: boolean) =>
  Effect.gen(function* () {
    if (named !== null && !ownPictures) return named;
    const [entry] = yield* readModels(client, named);
    if (entry !== undefined) {
      if (ownPictures) yield* checkPictures(entry.inputModalities);
      return entry.model;
    }
    // Own setup also runs custom models absent from the list.
    if (named !== null) return named;
    return yield* new NoModel();
  });

/**
 * Makes the handshake, checks the person is signed in, and answers the model a run uses, with
 * `ownKey` when the sign-in it read is an API key of theirs.
 */
export const probeCodex = (
  client: CodexClient,
  cwd: string,
  preferredModel?: string,
  ownPictures = false,
) =>
  Effect.gen(function* () {
    yield* initialize(client, CLIENT_INFO);
    const answer = yield* client.request("account/read", {}, AccountAnswer);
    if (answer.account === null && answer.requiresOpenaiAuth)
      return yield* Effect.fail(new CodexSignedOut({ inFile: yield* signInInFile(client, cwd) }));
    const pays = answer.account?.type === "apiKey" ? { ownKey: true as const } : {};
    const chosen = preferredModel?.trim() ?? "";
    if (chosen !== "") return { model: yield* modelOf(client, chosen, ownPictures), ...pays };
    const read = yield* client.request("config/read", { cwd, includeLayers: false }, ModelConfig);
    return { model: yield* modelOf(client, read.config.model ?? null, ownPictures), ...pays };
  });

// Only compare the reported path. A harness cannot choose a folder for ApplyCalm to read.
const initializeAccount = (client: CodexClient, home: string | undefined) =>
  Effect.gen(function* () {
    const session = yield* initialize(client, CLIENT_INFO);
    if (home !== undefined && session.codexHome !== home)
      yield* new CodexGone({ message: "Codex selected another home." });
  });

/** Codex's account, with its email and plan when `details` asks for them. */
const readAccount = (client: CodexClient, details: boolean) =>
  details
    ? client.request("account/read", {}, AccountDetails).pipe(
        Effect.map((answer) => ({
          ...answer,
          person: {
            details: {
              email: lineOrNull(answer.account?.email),
              plan: lineOrNull(answer.account?.planType),
            },
          },
        })),
      )
    : client
        .request("account/read", {}, AccountAnswer)
        .pipe(Effect.map((answer) => ({ ...answer, person: {} })));

/** Reads sign-in status, Codex config model, and available models for Settings. */
export const inspectCodex = (
  client: CodexClient,
  cwd: string,
  onAccount?: (kind: string | null) => void,
  { expectedHome, details = false }: InspectOptions = {},
) =>
  Effect.gen(function* () {
    yield* initializeAccount(client, expectedHome);
    const answer = yield* readAccount(client, details);
    const signedIn = !(answer.account === null && answer.requiresOpenaiAuth);
    const accountKind = answer.account?.type ?? null;
    onAccount?.(accountKind);
    if (!signedIn) {
      const result: CodexInspection = {
        signedIn: false,
        accountKind,
        configuredModel: null,
        configuredEffort: null,
        configuredServiceTier: null,
        models: [],
        signInInFile: yield* signInInFile(client, cwd),
      };
      return result;
    }
    const read = yield* client.request("config/read", { cwd, includeLayers: false }, ModelConfig);
    const listed = yield* readModels(client);
    const models: CodexModelOption[] = listed
      .filter((entry) => entry.hidden !== true)
      .map((entry) => ({
        id: entry.model,
        displayName: entry.displayName ?? entry.model,
        isDefault: entry.isDefault,
      }));
    const result: CodexInspection = {
      signedIn: true,
      accountKind,
      configuredModel: read.config.model ?? null,
      configuredEffort: textOrNull(read.config.model_reasoning_effort),
      configuredServiceTier: textOrNull(read.config.service_tier),
      models,
      ...answer.person,
    };
    return result;
  });

const ChatGptLoginResponse = Schema.Struct({
  type: Schema.Literal("chatgpt"),
  loginId: Schema.String,
  authUrl: Schema.String,
});
const LoginCompleted = Schema.Struct({
  loginId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  success: Schema.Boolean,
  error: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

/** Allows only plain https sign-in URLs with no embedded credentials. */
export function isSafeAuthUrl(raw: string): boolean {
  const parsed = URL.parse(raw);
  return (
    parsed !== null &&
    parsed.protocol === "https:" &&
    parsed.hostname !== "" &&
    parsed.username === "" &&
    parsed.password === ""
  );
}

const nextEvent = (client: CodexClient, events: PubSub.Subscription<CodexEvent>) =>
  Effect.gen(function* () {
    const [sent] = yield* PubSub.takeUpTo(events, 1);
    if (sent !== undefined) return sent;
    return yield* Effect.raceFirst(
      PubSub.take(events),
      Effect.flatMap(client.stopped, Effect.fail),
    );
  });

export type CodexLoginOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

/** Runs Codex's native ChatGPT browser login over app-server without touching tokens. */
export const startCodexChatGptLogin = (
  client: CodexClient,
  home: string,
  openBrowser: (url: string) => Promise<void>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const events = yield* client.subscribe;
      yield* initializeAccount(client, home);
      const started = yield* client.request(
        "account/login/start",
        { type: "chatgpt" },
        ChatGptLoginResponse,
      );
      if (!isSafeAuthUrl(started.authUrl)) {
        const invalid: CodexLoginOutcome = { ok: false, error: "invalidUrl" };
        return invalid;
      }
      yield* Effect.promise(() => openBrowser(started.authUrl));
      const checkEvent = Effect.gen(function* () {
        const event = yield* nextEvent(client, events);
        if (event.method !== "account/login/completed") return undefined;
        const done = yield* Schema.decodeUnknownEffect(LoginCompleted)(event.params);
        if (done.loginId !== undefined && done.loginId !== null && done.loginId !== started.loginId)
          return undefined;
        const outcome: CodexLoginOutcome = done.success
          ? { ok: true }
          : { ok: false, error: done.error ?? "failed" };
        return outcome;
      });
      return yield* Effect.repeat(checkEvent, { until: (result) => result !== undefined });
    }),
  );

const ApiKeyLoginResponse = Schema.Struct({ type: Schema.Literal("apiKey") });

/**
 * Signs Codex in with an OpenAI API key, which Codex keeps in its home as it keeps a ChatGPT
 * sign-in. The key is in the request, so no word of a refusal is kept, as T3 Code keeps none.
 */
export const startCodexApiKeyLogin = (
  client: CodexClient,
  home: string,
  apiKey: Redacted.Redacted,
  onRequest: () => void,
) =>
  Effect.gen(function* () {
    yield* initializeAccount(client, home);
    const params = { type: "apiKey", apiKey: Redacted.value(apiKey) };
    // Codex can save the key even if we never receive its reply.
    onRequest();
    return yield* client.request("account/login/start", params, ApiKeyLoginResponse).pipe(
      Effect.as<CodexLoginOutcome>({ ok: true }),
      Effect.catch(() => Effect.succeed<CodexLoginOutcome>({ ok: false, error: "refused" })),
    );
  });

/** Removes the sign-in Codex keeps in this client's home, then verifies its account is gone. */
export const signOutCodex = (client: CodexClient, home: string) =>
  Effect.gen(function* () {
    yield* initializeAccount(client, home);
    const { account } = yield* client.request("account/read", {}, AccountAnswer);
    if (account === null) return;
    if (account.type !== "chatgpt" && account.type !== "apiKey")
      yield* new CodexGone({ message: "Codex does not manage this login." });
    yield* client.request("account/logout", undefined, Schema.Struct({}));
    const answer = yield* client.request("account/read", {}, AccountAnswer);
    if (answer.account !== null) yield* new CodexStillSignedIn();
  });
