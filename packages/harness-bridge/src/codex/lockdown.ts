// The Codex lockdown of ARCHITECTURE §3.3, as spikes/codex-lockdown probed it on Codex 0.172.0.
// scripts/record-lockdown.ts and scripts/record-search.ts probed the locked thread and the search
// thread again on 0.179.0.
// The owner reads every change to this file line by line (AGENTS.md, rule 28).
import { Data, Effect, Schema } from "effect";
import { type Answerer, Declined } from "./client.ts";
import {
  type CodexStart,
  type ConfigUnread,
  type Provider,
  ProviderSettings,
  readProvider,
} from "./provider.ts";
import { withoutConnection } from "../typed.ts";
import { entryForCustom } from "./custom-model.ts";
import {
  isOn,
  isTyped,
  type Tables,
  type TypedSettings,
  typedSettings,
  withoutTyped,
} from "./typed.ts";

/** ApplyCalm's MCP server, as the thread declares it to Codex. */
export interface ApplyCalmServer {
  readonly url: string;
  readonly authorization: string;
  /** How long Codex waits for one of ApplyCalm's tools. T3 Code gives its own 65 minutes. */
  readonly toolTimeoutSec: number;
}

// Every setting Codex 0.179 offers for removing a built-in tool or a piece of the user's setup.
// Key names are from codex-rs/config/src/config_toml.rs and codex-rs/features/src/lib.rs.
const FEATURES_OFF = [
  "shell_tool",
  "unified_exec",
  "view_image",
  "goals",
  "sleep_tool",
  "multi_agent",
  "multi_agent_v2",
  "image_generation",
  "apps",
  "plugins",
  "remote_plugin",
  "tool_suggest",
  "hooks",
  "skill_search",
  "code_mode_host",
  "browser_use",
  "browser_use_external",
  "computer_use",
  "in_app_browser",
  "memories",
  // Codex's old names for `apps` and `memories`. It applies features in the order of their names,
  // so these win over the new names when the person's config has them (features/src/legacy.rs).
  "connectors",
  "memory_tool",
  // On by default. Each thread would run the person's shell startup file, outside the sandbox.
  "shell_snapshot",
  // These put the person's own text before the model. The second turns the first on.
  "token_budget",
  "context_management",
  // The catalog's `tool_mode: null` leaves Codex's JavaScript tool to these.
  "code_mode",
  "code_mode_only",
  "config_tools",
  "request_permissions_tool",
  "send_message_to_user_async",
  "deferred_executor",
  "current_time_reminder",
  "rollout_budget",
  "network_proxy",
];

// Telemetry stays off in both locked and own-setup modes so CV/profile prompts are never sent to
// corporate OTEL or analytics endpoints without notice.
const TELEMETRY_OFF = {
  "analytics.enabled": false,
  "otel.exporter": "none",
  "otel.trace_exporter": "none",
  "otel.metrics_exporter": "none",
};

// Codex reads these only when it starts. Plugins sync before any thread, and the telemetry
// exporters are built once, so both the probe and the locked thread pass them. Statsig, a feature
// flag service, would get the account's identity.
const BASE_LAUNCH_SETTINGS = {
  "features.plugins": false,
  "features.code_mode_host": false,
  "features.multi_env_copy_file": false,
  "features.statsig_gates": false,
  ...TELEMETRY_OFF,
};

const launchSettings = (catalogFile: string | undefined) => ({
  ...(catalogFile === undefined ? {} : { model_catalog_json: catalogFile }),
  ...BASE_LAUNCH_SETTINGS,
});

/** The person's own launch arguments, as they typed them in Settings. */
type Args = readonly string[];

// How ApplyCalm speaks to Codex, whatever the person typed: over standard input and output, with an
// app server that stays (cli/src/main.rs).
const CONNECTION = {
  alone: ["--print-startup-config", "--startup-oauth"],
  withValue: [
    "--listen",
    "--ws-auth",
    "--ws-token-file",
    "--ws-token-sha256",
    "--ws-shared-secret-file",
    "--ws-issuer",
    "--ws-audience",
    "--ws-max-clock-skew-seconds",
  ],
};

// The person's arguments come last, as Codex follows the last of two that name one setting.
const configArguments = (settings: Readonly<Record<string, unknown>>, args: Args): Args => [
  "app-server",
  // Each `-c key=value` takes a TOML value. JSON strings and booleans are valid TOML.
  ...Object.entries(settings).flatMap(([key, value]) => ["-c", `${key}=${JSON.stringify(value)}`]),
  ...withoutConnection(args, CONNECTION),
];

/** The arguments for `codex` during the probe, keeping launch lockdown without hiding models. */
export const probeLaunchArguments = (args: Args = []): Args =>
  configArguments(BASE_LAUNCH_SETTINGS, args);

/** The arguments for `codex`: the app server, with the settings Codex reads only at launch. */
export const launchArguments = (catalogFile: string | undefined, args: Args = []): Args =>
  configArguments(launchSettings(catalogFile), args);

/**
 * The arguments for `codex` when the person explicitly enabled "Run this AI with my own setup"
 * (ARCHITECTURE §3.3). Keeps telemetry off while leaving plugins and the model catalog unlocked.
 */
export const ownSetupLaunchArguments = (args: Args = []): Args =>
  configArguments(TELEMETRY_OFF, args);

const CatalogEntry = Schema.Record(Schema.String, Schema.Unknown);
/** What `codex debug models --bundled` prints. */
export const Catalog = Schema.Struct({ models: Schema.Array(CatalogEntry) });

/** The model has no entry in the catalog of the installed Codex. */
export class ModelNotInCatalog extends Data.TaggedError("ModelNotInCatalog")<{
  readonly model: string;
}> {}

// Each field that adds built-in tools whatever the features say, off unless the person's arguments
// switch on a feature that needs it: the shell, the patch tool, JavaScript-only tool mode, native
// subagents, the clock and message tools, and MCP tools deferred to a search.
const fieldsOff = (typed: TypedSettings) => ({
  ...(isOn(typed, "shell_tool", "unified_exec")
    ? {}
    : { shell_type: "disabled", apply_patch_tool_type: null }),
  ...(isOn(typed, "code_mode", "code_mode_only") ? {} : { tool_mode: null }),
  ...(isOn(typed, "multi_agent", "multi_agent_v2") ? {} : { multi_agent_version: null }),
  ...(isOn(typed, "sleep_tool", "current_time_reminder", "send_message_to_user_async")
    ? {}
    : { experimental_supported_tools: [] }),
  ...(isOn(typed, "tool_search") ? {} : { supports_search_tool: false }),
});

/**
 * The catalog file for `model`, from `codex debug models --bundled`, with `fieldsOff`. A model
 * outside that list needs its name in `custom`, the models the person typed in Settings.
 */
export const lockedCatalog = (
  bundled: typeof Catalog.Type,
  model: string,
  args: Args = [],
  custom: readonly string[] = [],
) => {
  const entry =
    bundled.models.find((candidate) => candidate["slug"] === model) ??
    (custom.includes(model) ? entryForCustom(bundled.models, model) : undefined);
  if (entry === undefined) return Effect.fail(new ModelNotInCatalog({ model }));
  return Effect.succeed({
    models: [{ ...entry, ...fieldsOff(typedSettings(args)) }],
  });
};

/** The parts of `config/read`'s answer the lockdown reads. */
export const ConfigAnswer = Schema.Struct({
  config: Schema.Struct({
    ...ProviderSettings,
    mcp_servers: Schema.optionalKey(Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown))),
    responses_api_metadata: Schema.optionalKey(
      Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown)),
    ),
  }),
});
/** The part of `skills/list`'s answer the lockdown reads. */
export const SkillsAnswer = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({ skills: Schema.Array(Schema.Struct({ name: Schema.String })) }),
  ),
});

/** What the person set up in their own Codex, read before each thread (`config/read`, `skills/list`). */
export interface UserSetup {
  readonly servers: readonly string[];
  readonly skills: readonly string[];
  /** The names of the values the person has Codex add to each request. */
  readonly metadata: readonly string[];
  /** The tables those servers and values are in, for what the person's arguments add to them. */
  readonly tables: Tables;
  readonly provider: Provider;
}

/** Reads the answers of `config/read` and `skills/list`, for a Codex that starts as `start`. */
export const readUserSetup = (
  { config }: typeof ConfigAnswer.Type,
  skills: typeof SkillsAnswer.Type,
  start?: CodexStart,
): Effect.Effect<UserSetup, ConfigUnread> =>
  Effect.map(readProvider(config, start), (provider) => {
    const tables = {
      mcp_servers: config.mcp_servers ?? {},
      responses_api_metadata: config.responses_api_metadata ?? {},
    };
    return {
      servers: Object.keys(tables.mcp_servers),
      skills: skills.data.flatMap((entry) => entry.skills.map((skill) => skill.name)),
      metadata: Object.keys(tables.responses_api_metadata),
      tables,
      provider,
    };
  });

/** The person's Codex sends its runs elsewhere, and the person has not confirmed it. */
export class ProviderNotConfirmed extends Data.TaggedError("ProviderNotConfirmed")<Provider> {}

/** Fails unless the provider is OpenAI's, or the very one the person confirmed (owner, 2026-12-02). */
export const checkProvider = (
  setup: UserSetup,
  confirmed: Provider | undefined,
): Effect.Effect<void, ProviderNotConfirmed> => {
  const { name, address, backend, hash } = setup.provider;
  const elsewhere = name !== null || address !== null || backend !== undefined;
  const same = hash !== undefined && confirmed?.hash === hash;
  return elsewhere && !same ? Effect.fail(new ProviderNotConfirmed(setup.provider)) : Effect.void;
};

/** The person has an MCP server of their own named `applycalm`, which ApplyCalm's answers trust. */
export class ServerNameTaken extends Data.TaggedError("ServerNameTaken")<{
  readonly name: string;
}> {}

// How Codex merges the person's `applycalm` with ApplyCalm's own was never probed, so no thread starts.
export const checkServers = (setup: UserSetup): Effect.Effect<void, ServerNameTaken> =>
  setup.servers.includes("applycalm")
    ? Effect.fail(new ServerNameTaken({ name: "applycalm" }))
    : Effect.void;

/** Only an MCP elicitation reaches ApplyCalm. Codex refuses every other approval itself. */
const APPROVAL_POLICY = {
  granular: {
    mcp_elicitations: true,
    request_permissions: false,
    rules: false,
    sandbox_approval: false,
    skill_approval: false,
  },
};

// What every locked thread sets, whichever tools it is given.
const sharedSettings = (setup: UserSetup, compactPrompt: string) => ({
  ...Object.fromEntries(FEATURES_OFF.map((name) => [`features.${name}`, false])),
  project_doc_max_bytes: 0,
  include_permissions_instructions: false,
  include_apps_instructions: false,
  include_collaboration_mode_instructions: false,
  "tools.experimental_request_user_input.enabled": false,
  // Off by default, but the user's config can turn the plan tool on.
  "tools.update_plan.enabled": false,
  "agents.enabled": false,
  // The user's notify program gets each turn's input and the model's last answer.
  notify: [],
  // Goes with each request, to the search service too. Codex lays this over the person's table name
  // by name (config/src/merge.rs), so a blank takes each value away and the names still go.
  responses_api_metadata: Object.fromEntries(setup.metadata.map((name) => [name, ""])),
  // Outranks the user's `compact_prompt` and its file. Codex treats an empty one as unset.
  compact_prompt: compactPrompt,
  skills: {
    include_instructions: false,
    bundled: { enabled: false },
    config: setup.skills.map((name) => ({ name, enabled: false })),
  },
});

// Codex reads each dot of a setting's key as a step into a table (config/src/overrides.rs), so
// a server named "made.up" stays on under `mcp_servers.made.up.enabled`. Each name goes into the
// table whole, which Codex lays over the person's own servers (config/src/merge.rs). One that the
// person's arguments name stays on.
const serversOff = (setup: UserSetup, typed: TypedSettings) =>
  Object.fromEntries(
    setup.servers
      .filter((name) => !isTyped(typed, `mcp_servers.${name}`))
      .map((name) => [name, { enabled: false }]),
  );

const threadSettings = ({ setup, server, compactPrompt, args = [] }: LockedThread) => {
  const typed = typedSettings(args);
  return withoutTyped(
    {
      ...sharedSettings(setup, compactPrompt),
      web_search: "disabled",
      mcp_servers: {
        ...serversOff(setup, typed),
        // No argument reaches this one, as `checkServers` lets no other server take its name.
        applycalm: {
          url: server.url,
          http_headers: { Authorization: server.authorization },
          tool_timeout_sec: server.toolTimeoutSec,
          omit_tools_from: ["code_mode", "deferred"],
        },
      },
    },
    typed,
    setup.tables,
  );
};

// A thread that only searches (§5.2): the web, live, and no server of ApplyCalm's, so the model
// that writes queries and addresses holds no profile and no page of ApplyCalm's browser.
const searchSettings = (setup: UserSetup, compactPrompt: string, typed: TypedSettings) => ({
  ...sharedSettings(setup, compactPrompt),
  mcp_servers: serversOff(setup, typed),
  web_search: "live",
  // Codex's own search tool, which tells ApplyCalm each result's address. Without this, Codex
  // gives a model its list does not mark as "lite" OpenAI's hosted search, which tells none
  // (core/src/tools/spec_plan.rs). In 0.174.0's own list that is gpt-5.5 alone.
  "features.standalone_web_search": true,
  // Codex's block with the run folder's path, the shell, the date and the timezone. This model
  // can open a site, and the path names the person's account (core/src/session/world_state.rs).
  include_environment_context: false,
  // The person's own place, sites and result size for a search, which Codex would send the search
  // service. A boolean here replaces their table, and Codex reads it as no settings
  // (config/src/merge.rs, config/src/config_toml.rs).
  "tools.web_search": false,
});

export interface LockedThread {
  /** A folder made for the run, never the person's home or workspace (§3.3, item 2). */
  readonly cwd: string;
  readonly model: string;
  /** ApplyCalm's prompt, in place of Codex's. */
  readonly prompt: string;
  /** What Codex is told when it shortens a long thread. */
  readonly compactPrompt: string;
  readonly setup: UserSetup;
  readonly server: ApplyCalmServer;
  /** The person's own launch arguments, which win over every setting of the lockdown. */
  readonly args?: Args;
}

/** A locked thread that only searches the web, and has none of ApplyCalm's tools. */
export type SearchThread = Omit<LockedThread, "server">;

const BASE = ["model_instructions_file", "experimental_instructions_file", "instructions"];
const DEVELOPER = "developer_instructions";

/**
 * Where ApplyCalm's prompt goes in `thread/start`: in place of Codex's own, or beside it when the
 * person's arguments take that place or the run has their own setup. When they take both, it goes
 * before the task (`taskWith`).
 */
const promptPlace = (typed: TypedSettings, ownSetup: boolean) => {
  if (!ownSetup && !isTyped(typed, ...BASE)) return "base";
  return isTyped(typed, DEVELOPER) ? "task" : "developer";
};

interface Instructions {
  readonly baseInstructions?: string;
  readonly developerInstructions?: string;
}

const instructionsFor = (typed: TypedSettings, prompt: string): Instructions => {
  const place = promptPlace(typed, false);
  if (place === "task") return {};
  if (place === "developer") return { developerInstructions: prompt };
  // Outranks the user's `developer_instructions`. Codex sends no empty developer message.
  const none = isTyped(typed, DEVELOPER) ? {} : { developerInstructions: "" };
  return { baseInstructions: prompt, ...none };
};

/** The task as the turn sends it, after ApplyCalm's prompt when that has no other place. */
export const taskWith = (
  turn: { readonly prompt: string; readonly task: string },
  { args = [], ownSetup = false }: { readonly args?: Args; readonly ownSetup?: boolean },
) =>
  promptPlace(typedSettings(args), ownSetup) === "task"
    ? `${turn.prompt}\n\n${turn.task}`
    : turn.task;

// What `thread/start` carries beside the settings, for every locked thread.
const lockedStart = (thread: SearchThread) => {
  const typed = typedSettings(thread.args ?? []);
  return {
    cwd: thread.cwd,
    model: thread.model,
    ...instructionsFor(typed, thread.prompt),
    ...(isTyped(typed, "approval_policy") ? {} : { approvalPolicy: APPROVAL_POLICY }),
    // Outranks the user's `approvals_reviewer`, which can hand approvals to a model.
    ...(isTyped(typed, "approvals_reviewer") ? {} : { approvalsReviewer: "user" }),
    ...(isTyped(typed, "sandbox_mode", "default_permissions", "permissions")
      ? {}
      : { sandbox: "read-only" }),
    ephemeral: true,
  };
};

/** The parameters of `thread/start` for a locked thread. */
export const lockedThreadStart = (thread: LockedThread) => ({
  ...lockedStart(thread),
  config: threadSettings(thread),
});

/** The parameters of `thread/start` for a locked thread that only searches the web. */
export const searchThreadStart = (thread: SearchThread) => {
  const typed = typedSettings(thread.args ?? []);
  return {
    ...lockedStart(thread),
    config: withoutTyped(
      searchSettings(thread.setup, thread.compactPrompt, typed),
      typed,
      thread.setup.tables,
    ),
  };
};

/** A thread started with the person's own Codex setup (ARCHITECTURE §3.3 override). */
export type OwnSetupThread = Omit<LockedThread, "setup">;

/**
 * The parameters of `thread/start` when the person opted into "Run this AI with my own setup"
 * (ARCHITECTURE §3.3): keeps the isolated run folder (`cwd`) and ApplyCalm's MCP server, adds
 * ApplyCalm's task brief via `developerInstructions`, and leaves the person's own tools, skills,
 * MCP servers, sandbox, approval policy, and base prompt intact.
 */
export const ownSetupThreadStart = (thread: OwnSetupThread) => ({
  cwd: thread.cwd,
  model: thread.model,
  ...(promptPlace(typedSettings(thread.args ?? []), true) === "task"
    ? {}
    : { developerInstructions: thread.prompt }),
  ephemeral: true,
  config: {
    ...withoutTyped({ compact_prompt: thread.compactPrompt }, typedSettings(thread.args ?? [])),
    "mcp_servers.applycalm": {
      url: thread.server.url,
      http_headers: { Authorization: thread.server.authorization },
      tool_timeout_sec: thread.server.toolTimeoutSec,
      omit_tools_from: ["code_mode", "deferred"],
    },
  },
});

const Field = Schema.Struct({
  enum: Schema.optionalKey(Schema.Array(Schema.String)),
  oneOf: Schema.optionalKey(Schema.Array(Schema.Struct({ const: Schema.String }))),
  default: Schema.optionalKey(Schema.Unknown),
});
const Elicitation = Schema.Struct({
  serverName: Schema.String,
  mode: Schema.String,
  requestedSchema: Schema.optionalKey(
    Schema.Struct({ properties: Schema.optionalKey(Schema.Record(Schema.String, Field)) }),
  ),
});
type Elicitation = typeof Elicitation.Type;

// T3 Code's way to allow an MCP elicitation once: pick each field's "allow once" option.
const allowOnce = (elicitation: Elicitation) => {
  const fields = Object.entries(elicitation.requestedSchema?.properties ?? {});
  const content = Object.fromEntries(
    fields.flatMap(([key, field]) => {
      const options = [...(field.oneOf ?? []).map((option) => option.const), ...(field.enum ?? [])];
      const once = options.find((option) => /^(?:once|accept|approve|allow)/i.test(option.trim()));
      if (once !== undefined) return [[key, once]];
      return field.default === undefined || field.default === null ? [] : [[key, field.default]];
    }),
  );
  return { action: "accept", content, _meta: null };
};

const DECLINED_ELICITATION = { action: "decline", content: null, _meta: null };

// What ApplyCalm answers each approval Codex can ask for, as the probe answered them.
const REFUSALS: Readonly<Record<string, unknown>> = {
  "item/commandExecution/requestApproval": { decision: "decline" },
  "item/fileChange/requestApproval": { decision: "decline" },
  "item/permissions/requestApproval": { permissions: {} },
  "item/tool/requestUserInput": { answers: {} },
};

/**
 * ApplyCalm's answers on a locked thread: a form from ApplyCalm's own server is allowed once,
 * and everything else is refused (ARCHITECTURE §3.3, item 4).
 */
export const lockedAnswer: Answerer = (method, params) => {
  if (method === "mcpServer/elicitation/request") {
    return Schema.decodeUnknownEffect(Elicitation)(params).pipe(
      Effect.map((elicitation) =>
        elicitation.serverName === "applycalm" && elicitation.mode === "form"
          ? allowOnce(elicitation)
          : DECLINED_ELICITATION,
      ),
      Effect.mapError(() => new Declined({ message: "ApplyCalm cannot read this elicitation" })),
    );
  }
  const refusal = REFUSALS[method];
  return refusal === undefined
    ? Effect.fail(new Declined({ message: `ApplyCalm answers no ${method}` }))
    : Effect.succeed(refusal);
};
