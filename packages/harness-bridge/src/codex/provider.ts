// Where the person's Codex sends its runs, read from their config before each thread, so ApplyCalm
// can ask about it (ARCHITECTURE §3.3). Which setting Codex follows is from its source at 0.179.0:
// core/src/config/mod.rs and model-provider-info/src/lib.rs.
import { createHash } from "node:crypto";
import { Data, Effect, Option, Schema } from "effect";

/**
 * Where a person's Codex sends its runs. All of it is OpenAI's own when nothing here is set. An
 * address can hold a token, and this goes to the page, the history and a file, so it holds origins.
 */
export interface Provider {
  readonly name: string | null;
  /** The origin of the runs' address, or null for the named provider's own, or OpenAI's. */
  readonly address: string | null;
  /** The origin of their `chatgpt_base_url`, left out when it is ChatGPT's own or no run asks it. */
  readonly backend?: string;
  /**
   * The service the runs go to, when ApplyCalm cannot tell at which address. The address can change
   * with no trace, so the person's answer covers the one run it was given for.
   */
  readonly service?: string;
  /** SHA-256 of the whole addresses. An answer kept before 2026-12-23 has none, and holds no more. */
  readonly hash?: string;
}

/** What `account/read` answers of the person's sign-in. */
export const AccountAnswer = Schema.Struct({
  account: Schema.NullOr(
    Schema.Struct({
      type: Schema.String,
      /** Of an `amazonBedrock` one. Codex takes the region of a key it manages from the key. */
      usesCodexManagedCredentials: Schema.optionalKey(Schema.Unknown),
    }),
  ),
  requiresOpenaiAuth: Schema.Boolean,
});

/** What `config/read` answers of the person's provider. */
export const ProviderSettings = {
  model_provider: Schema.optionalKey(Schema.NullOr(Schema.String)),
  openai_base_url: Schema.optionalKey(Schema.NullOr(Schema.String)),
  chatgpt_base_url: Schema.optionalKey(Schema.NullOr(Schema.String)),
  model_providers: Schema.optionalKey(Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown))),
};
const Settings = Schema.Struct(ProviderSettings);
const text = Schema.optionalKey(Schema.NullOr(Schema.String));
const aws = Schema.optionalKey(Schema.NullOr(Schema.Struct({ region: text })));
const readEntry = Schema.decodeUnknownOption(
  Schema.Struct({ name: text, base_url: text, aws, project_id: text, location: text }),
);

/** The person's Codex settings do not say where its runs go in a way ApplyCalm can read. */
export class ConfigUnread extends Data.TaggedError("ConfigUnread")<{
  readonly message: string;
}> {}

// Codex makes Google's address from a project and a location (model-provider/src/gcp).
const GOOGLE = {
  id: "gcp",
  name: "Google Cloud Vertex AI",
  address: (project: string, location: string) =>
    `https://aiplatform.googleapis.com/v1/projects/${project}/locations/${location}/publishers/openai/v1`,
};
// Codex makes Amazon's addresses from a region. It picks Amazon and Google by the entry's own name
// for a provider the person adds. It does not check the region of the second (model-provider/src/amazon_bedrock).
const AMAZON = [
  {
    id: "amazon-bedrock",
    name: "Amazon Bedrock",
    address: (region: string) => `https://bedrock-mantle.${region}.api.aws/openai/v1`,
  },
  {
    id: "amazon-bedrock-runtime",
    name: "Amazon Bedrock Runtime",
    address: (region: string) => `https://bedrock-runtime.${region}.amazonaws.com/openai/v1`,
  },
];
// Codex carries these too, on this computer unless its environment names another address.
const LOCAL_PORTS = new Map([
  ["ollama", 11_434],
  ["lmstudio", 1234],
]);
// Codex answers with its own default when the person set none.
const CHATGPT = "https://chatgpt.com/backend-api";

type Environment = Readonly<Record<string, string>>;

/** What decides an address besides the config: how Codex starts, and where. */
export interface CodexStart {
  /** The whole environment Codex gets. */
  readonly env?: Environment;
  readonly platform?: NodeJS.Platform;
  /** The sign-in Codex answers. Without one, ApplyCalm cannot tell which it uses. */
  readonly account?: typeof AccountAnswer.Type;
}

const kept = (value: string | undefined) => (value?.trim() ? value : undefined);

/**
 * Codex's own variable `name`. Windows reads one whatever its case, and of two spellings Node
 * passes on the one that sorts first.
 */
const variable = ({ env = {}, platform = process.platform }: CodexStart, name: string) => {
  const spelled = Object.keys(env).filter((key) => key.toUpperCase() === name);
  return kept(env[(platform === "win32" ? spelled.toSorted()[0] : undefined) ?? name]);
};

// Codex reads its port as a u16, and takes its own for anything else.
const portOf = (written: string | undefined, own: number) =>
  written !== undefined && /^\+?\d+$/.test(written) && Number(written) <= 65_535
    ? Number(written)
    : own;

const localAddress = (port: number, start: CodexStart) =>
  variable(start, "CODEX_OSS_BASE_URL") ??
  `http://localhost:${String(portOf(variable(start, "CODEX_OSS_PORT"), port))}/v1`;

const unread = (setting: string) =>
  Effect.fail(new ConfigUnread({ message: `ApplyCalm cannot read the person's ${setting}` }));

const checked = (setting: string, address: string | null | undefined) =>
  address === null || address === undefined || address.trim() !== ""
    ? Effect.succeed(address ?? null)
    : unread(setting);

/**
 * The address Amazon's `provider` has in the region of the person's config. Without one, Codex's own
 * `.env` file can replace the region of the environment, and a key Codex manages has its own, so
 * only the service is certain. A region that is no plain name could be another host.
 */
const amazonAddress = (
  provider: (typeof AMAZON)[number],
  configured: string | null | undefined,
  start: CodexStart,
) => {
  const own = kept(configured ?? undefined)?.trim();
  const region = own ?? variable(start, "AWS_REGION") ?? variable(start, "AWS_DEFAULT_REGION");
  if (region !== undefined && !/^[a-z0-9-]+$/.test(region.trim()))
    return unread(`region for ${provider.name}`);
  const known = start.account?.account?.usesCodexManagedCredentials === false;
  return Effect.succeed(
    own !== undefined && known
      ? { address: provider.address(own) }
      : { address: null, service: provider.name },
  );
};

/**
 * The address Google's service has for the project and the location of the person's `entry`. When
 * it lacks one, Codex's own `.env` file can replace the environment's, so only the service is certain.
 */
const googleAddress = (entry: {
  readonly project_id?: string | null;
  readonly location?: string | null;
}) => {
  const [project, location] = [entry.project_id?.trim(), entry.location?.trim()];
  if ([project, location].some((part) => part !== undefined && !/^[A-Za-z0-9-]+$/.test(part)))
    return unread(`project or location for ${GOOGLE.name}`);
  return Effect.succeed(
    project === undefined || location === undefined
      ? { address: null, service: GOOGLE.name }
      : { address: GOOGLE.address(project, location) },
  );
};

/** Where the runs go, whole, with the `title` a person's entry with no address gives itself. */
interface Destination {
  readonly name: string | null;
  readonly address: string | null;
  readonly backend?: string | undefined;
  readonly service?: string;
  readonly title?: string | null | undefined;
}

const originOf = (address: string | null | undefined) =>
  Effect.gen(function* () {
    if (address === null || address === undefined) return null;
    const origin = URL.canParse(address) ? new URL(address).origin : "null";
    return origin === "null" ? yield* unread("provider's address") : origin;
  });

/** The provider as ApplyCalm shows and keeps it, for the whole addresses in `to`. */
export const providerAt = (to: Destination) =>
  Effect.gen(function* () {
    const address = yield* originOf(to.address);
    const backend = yield* originOf(to.backend);
    const parts = [to.name, to.address, to.backend, to.service, to.title];
    const whole = JSON.stringify(parts.map((part) => part ?? null));
    const hash = createHash("sha256").update(whole).digest("hex");
    const provider: Provider = {
      name: to.name,
      address,
      ...(backend === null ? {} : { backend }),
      ...(to.service === undefined ? {} : { service: to.service }),
      hash,
    };
    return provider;
  });

/** The person's own entry for the provider `name`, and its address. */
const entryOf = (settings: typeof Settings.Type, name: string) =>
  Effect.gen(function* () {
    const entries = settings.model_providers ?? {};
    if (!Object.hasOwn(entries, name)) return { listed: false, address: null, entry: {} };
    const setting = `model_providers.${name}`;
    const entry = readEntry(entries[name]);
    if (Option.isNone(entry)) return yield* unread(setting);
    const address = yield* checked(setting, entry.value.base_url);
    return { listed: true, address, entry: entry.value };
  });

const destinationOf = (settings: typeof Settings.Type, name: string, start: CodexStart) =>
  Effect.gen(function* () {
    const { listed, address, entry } = yield* entryOf(settings, name);
    // Codex takes an empty `openai_base_url` as none. It refuses a config that changes its `openai`
    // entry, up to 0.179.0 at least, so that address counts only if a later version takes one.
    if (name === "openai") {
      const own = yield* checked("openai_base_url", settings.openai_base_url || null);
      return { name: null, address: own ?? address };
    }
    if (address !== null) return { name, address };
    const port = LOCAL_PORTS.get(name);
    if (port !== undefined) return { name, address: localAddress(port, start) };
    const amazon = AMAZON.find((one) => one.id === name || one.name === entry.name);
    if (amazon !== undefined)
      return { name, ...(yield* amazonAddress(amazon, entry.aws?.region, start)) };
    if (name === GOOGLE.id || entry.name === GOOGLE.name)
      return { name, ...(yield* googleAddress(entry)) };
    // Codex sends a listed provider with no address to OpenAI's, unless its title names a service.
    return listed
      ? { name, address: null, title: entry.name }
      : yield* unread(`model_providers.${name}`);
  });

// Only a ChatGPT sign-in asks `chatgpt_base_url`. Codex answers no account for one it could not
// renew, so any it does not name as an API key counts as one.
const asksChatgpt = ({ account }: CodexStart) =>
  account === undefined || (account.requiresOpenaiAuth && account.account?.type !== "apiKey");

/**
 * Where the person's Codex sends its runs, by `settings` and how Codex starts.
 * With a ChatGPT sign-in, Codex asks `chatgpt_base_url` which server its runs go to
 * (model-provider/src/workspace_routing.rs), so an address other than ChatGPT's own counts too.
 */
export const readProvider = (settings: typeof Settings.Type, start: CodexStart = {}) =>
  Effect.gen(function* () {
    const name = settings.model_provider ?? "openai";
    const to = yield* destinationOf(settings, name, start);
    const backend = yield* checked("chatgpt_base_url", settings.chatgpt_base_url);
    const own = backend === null || backend.replace(/\/+$/, "") === CHATGPT;
    return yield* providerAt(own || !asksChatgpt(start) ? to : { ...to, backend });
  });
