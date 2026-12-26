// The entry of the locked catalog for a model the person typed in Settings, which the installed
// Codex does not list. It is the entry Codex would find for that name (its models-manager's
// manager.rs and model_info.rs, 0.172 and 0.179).
// The owner reads every change to this file line by line (AGENTS.md, rule 28).
type Entry = Readonly<Record<string, unknown>>;

// What Codex takes for a model like none of its own, under the names its catalog has. A field this
// leaves out stays as a listed model has it, such as those that say which tools a model gets.
const PLAIN: Entry = {
  description: null,
  default_reasoning_level: null,
  supported_reasoning_levels: [],
  visibility: "none",
  priority: 99,
  additional_speed_tiers: [],
  service_tiers: [],
  default_service_tier: null,
  availability_nux: null,
  upgrade: null,
  supports_reasoning_summary_parameter: true,
  default_reasoning_summary: "auto",
  support_verbosity: false,
  default_verbosity: null,
  truncation_policy: { mode: "bytes", limit: 10_000 },
  supports_image_detail_original: false,
  context_window: 272_000,
  max_context_window: 272_000,
  auto_compact_token_limit: null,
  comp_hash: null,
  effective_context_window_percent: 95,
  input_modalities: ["text", "image"],
  supports_experimental_context: false,
  use_responses_lite: false,
  supports_reasoning_effort_updates: false,
};

const slugOf = (entry: Entry) => (typeof entry["slug"] === "string" ? entry["slug"] : "");

/** The entry whose name is the longest beginning of `model`. */
const beginning = (models: readonly Entry[], model: string): Entry | undefined =>
  models
    .filter((entry) => slugOf(entry) !== "" && model.startsWith(slugOf(entry)))
    .toSorted((one, other) => slugOf(other).length - slugOf(one).length)[0];

/** `model` after the one name before a slash, as in `made-up/gpt-6`. */
const unspaced = (model: string) => /^[a-zA-Z0-9_-]+\/([^/]+)$/u.exec(model)?.[1];

/** An entry like `entry` for a model Codex knows nothing of. */
const plainLike = (entry: Entry): Entry =>
  Object.fromEntries(
    Object.entries(entry).map(([field, value]) => [field, field in PLAIN ? PLAIN[field] : value]),
  );

/** The entry of `models` the model `model` runs with, under its own name, or undefined for none. */
export function entryForCustom(models: readonly Entry[], model: string): Entry | undefined {
  const inside = unspaced(model);
  const like =
    beginning(models, model) ?? (inside === undefined ? undefined : beginning(models, inside));
  if (like !== undefined) return { ...like, slug: model };
  const [first] = models;
  return first && { ...plainLike(first), slug: model, display_name: model };
}
