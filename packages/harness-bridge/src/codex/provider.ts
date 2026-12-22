// Where the person's Codex sends its runs, read from their config before each thread, so ApplyCalm
// can ask about it (ARCHITECTURE §3.3). Which setting Codex follows is from its source at 0.179.0:
// core/src/config/mod.rs and model-provider-info/src/lib.rs.
import { Data, Effect, Option, Schema } from "effect";

/** Where a person's Codex sends its runs. All of it is OpenAI's own when nothing here is set. */
export interface Provider {
  readonly name: string | null;
  /** The address of the runs, or null for the named provider's own, or OpenAI's with no name. */
  readonly address: string | null;
  /** Their `chatgpt_base_url`, left out when it is ChatGPT's own. */
  readonly backend?: string;
}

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
const readEntry = Schema.decodeUnknownOption(Schema.Struct({ name: text, base_url: text, aws }));

/** The person's Codex settings do not say where its runs go in a way ApplyCalm can read. */
export class ConfigUnread extends Data.TaggedError("ConfigUnread")<{
  readonly message: string;
}> {}

// Codex carries this one and always sends it to one host of Google's (model-provider/src/gcp).
const GOOGLE = "gcp";
// Codex makes Amazon's addresses from a region, by the entry's own name for a provider the person
// adds. It does not check the region of the second (model-provider/src/amazon_bedrock).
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
  ["ollama", "11434"],
  ["lmstudio", "1234"],
]);
// Codex answers with its own default when the person set none.
const CHATGPT = "https://chatgpt.com/backend-api";

type Environment = Readonly<Record<string, string>>;
const kept = (value: string | undefined) => (value?.trim() ? value : undefined);

const localAddress = (port: string, env: Environment) =>
  kept(env["CODEX_OSS_BASE_URL"]) ?? `http://localhost:${kept(env["CODEX_OSS_PORT"]) ?? port}/v1`;

const unread = (setting: string) =>
  Effect.fail(new ConfigUnread({ message: `ApplyCalm cannot read the person's ${setting}` }));

const checked = (setting: string, address: string | null | undefined) =>
  address === null || address === undefined || address.trim() !== ""
    ? Effect.succeed(address ?? null)
    : unread(setting);

/**
 * The address Amazon's `provider` has in the region of the person's config, or null when only the
 * environment or AWS's own files name one. A region that is no plain name could be another host.
 */
const amazonAddress = (
  provider: (typeof AMAZON)[number],
  configured: string | null | undefined,
  env: Environment,
) => {
  const own = kept(configured ?? undefined)?.trim();
  const region = own ?? kept(env["AWS_REGION"]) ?? kept(env["AWS_DEFAULT_REGION"]);
  if (region !== undefined && !/^[a-z0-9-]+$/.test(region.trim()))
    return unread(`region for ${provider.name}`);
  return Effect.succeed(own === undefined ? null : provider.address(own));
};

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

const addressOf = (settings: typeof Settings.Type, name: string, env: Environment) =>
  Effect.gen(function* () {
    const { listed, address, entry } = yield* entryOf(settings, name);
    // Codex takes an empty `openai_base_url` as none. It refuses a config that changes its `openai`
    // entry, up to 0.179.0 at least, so that address counts only if a later version takes one.
    if (name === "openai")
      return (yield* checked("openai_base_url", settings.openai_base_url || null)) ?? address;
    const port = LOCAL_PORTS.get(name);
    if (address !== null) return address;
    if (port !== undefined) return localAddress(port, env);
    const amazon = AMAZON.find((one) => one.id === name || one.name === entry.name);
    if (amazon !== undefined) return yield* amazonAddress(amazon, entry.aws?.region, env);
    // Codex sends a listed provider with no address to OpenAI's.
    return listed || name === GOOGLE ? null : yield* unread(`model_providers.${name}`);
  });

/**
 * Where the person's Codex sends its runs, by `settings` and the environment Codex starts with.
 * With a ChatGPT sign-in, Codex asks `chatgpt_base_url` which server its runs go to
 * (model-provider/src/workspace_routing.rs), so an address other than ChatGPT's own counts too.
 */
export const readProvider = (settings: typeof Settings.Type, env: Environment = {}) =>
  Effect.gen(function* () {
    const name = settings.model_provider ?? "openai";
    const address = yield* addressOf(settings, name, env);
    const backend = yield* checked("chatgpt_base_url", settings.chatgpt_base_url);
    const provider: Provider = {
      name: name === "openai" ? null : name,
      address,
      ...(backend === null || backend.replace(/\/+$/, "") === CHATGPT ? {} : { backend }),
    };
    return provider;
  });
