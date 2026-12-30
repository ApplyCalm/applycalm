// Which of Codex's settings the person's launch arguments name, so the lockdown leaves those to
// them (ARCHITECTURE §3.3). `thread/start` outranks the arguments, so a setting of ApplyCalm's
// that stayed there would undo the person's. The owner reads every change to this file line by
// line (rule 28).

/** What the person's arguments set: each setting's path, as Codex reads it, and its TOML value. */
export type TypedSettings = ReadonlyMap<string, string>;

/** Where the string of TOML that opens at `at` ends. One that never ends holds all that follows. */
function endOfString(text: string, at: number): number {
  const quote = text[at] ?? "";
  const three = text.startsWith(quote.repeat(3), at);
  const marks = quote.repeat(three ? 3 : 1);
  let end = at + marks.length;
  // Only double quotes escape.
  while (end < text.length && !text.startsWith(marks, end))
    end += quote === '"' && text[end] === "\\" ? 2 : 1;
  end += marks.length;
  // A string between three may end in two quotes of its own.
  if (three && text[end] === quote) end += text[end + 1] === quote ? 2 : 1;
  return Math.min(end, text.length);
}

/** Splits `text` at each `mark` that is in no string and no bracket. */
function splitAt(text: string, mark: string): readonly string[] {
  const parts = [""];
  let depth = 0;
  let at = 0;
  while (at < text.length) {
    const opens = text[at] === '"' || text[at] === "'";
    const token = text.slice(at, opens ? endOfString(text, at) : at + 1);
    if (token === "{" || token === "[") depth += 1;
    else if (token === "}" || token === "]") depth -= 1;
    if (token === mark && depth === 0) parts.push("");
    else parts[parts.length - 1] += token;
    at += token.length;
  }
  return parts;
}

/** Each setting `value` gives at `path`: an inline table's own, one by one, or `value` itself. */
function settingsAt(path: string, value: string): readonly (readonly [string, string])[] {
  const table = /^\{(.*)\}$/su.exec(value.trim())?.[1];
  if (table === undefined) return [[path, value.trim()]];
  return splitAt(table, ",").flatMap((entry) => {
    const [name = "", ...rest] = splitAt(entry, "=");
    const step = splitAt(name.trim(), ".").map((part) =>
      part.trim().replace(/^(['"])(.*)\1$/u, "$2"),
    );
    return name.trim() === "" ? [] : settingsAt([path, ...step].join("."), rest.join("="));
  });
}

const FLAG = /^(--config|--enable|--disable|-c)(?:=(.*)|)$/su;

/** The settings `args` name with `-c`, `--config`, `--enable` and `--disable`. The last one counts. */
export function typedSettings(args: readonly string[]): TypedSettings {
  const typed = new Map<string, string>();
  const take = (flag: string, value: string) => {
    if (flag === "--enable" || flag === "--disable") {
      typed.set(`features.${value.trim()}`, String(flag === "--enable"));
      return;
    }
    const at = value.indexOf("=");
    if (at < 0) return;
    for (const [path, set] of settingsAt(value.slice(0, at).trim(), value.slice(at + 1)))
      typed.set(path, set);
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = (args[index] ?? "").replace(/^-c(?=[^=])/u, "-c=");
    const [, flag, inline] = FLAG.exec(arg) ?? [];
    if (flag === undefined) continue;
    if (inline === undefined) index += 1;
    take(flag, inline ?? args[index] ?? "");
  }
  return typed;
}

/** Whether the person names one of `paths`, a table around it or a setting inside it. */
export const isTyped = (typed: TypedSettings, ...paths: readonly string[]): boolean =>
  [...typed.keys()].some((key) =>
    paths.some((path) => key === path || key.startsWith(`${path}.`) || path.startsWith(`${key}.`)),
  );

/** Whether what is typed can give Codex a model that its own list doesn't hold. */
export const namesModels = (typed: TypedSettings): boolean =>
  isTyped(
    typed,
    "model",
    "model_catalog_json",
    "model_provider",
    "model_providers",
    "openai_base_url",
    "profile",
    "profiles",
  );

/** Whether the person switches one of `features` on. */
export const isOn = (typed: TypedSettings, ...features: readonly string[]): boolean =>
  features.some((feature) => (typed.get(`features.${feature}`) ?? "false") !== "false");

// The settings of ApplyCalm's that would still hold back what the person switches on.
const HOLDS_BACK: Readonly<Record<string, readonly string[]>> = {
  apps: ["features.connectors"],
  connectors: ["features.apps"],
  memories: ["features.memory_tool"],
  memory_tool: ["features.memories"],
  multi_agent: ["agents.enabled"],
  multi_agent_v2: ["agents.enabled"],
  unified_exec: ["features.shell_tool"],
  code_mode_only: ["features.code_mode"],
  context_management: ["features.token_budget"],
  web_search_request: ["web_search"],
  web_search_cached: ["web_search"],
};

type Table = Readonly<Record<string, unknown>>;
const isTable = (value: unknown): value is Table =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The person's tables whose names ApplyCalm can't choose, as Codex reads them with what is typed. */
export type Tables = Readonly<Record<string, Table>>;

/** ApplyCalm's `ours` with what the person typed `inside` the table, which is in `theirs`. */
function whole(ours: Table, inside: readonly string[], theirs: Table = {}): Table {
  const left = Object.entries(ours).filter(
    ([name]) => !inside.some((path) => path === name || path.startsWith(`${name}.`)),
  );
  const typed = Object.entries(theirs).filter(([name]) => !left.some(([own]) => own === name));
  return Object.fromEntries([...typed, ...left]);
}

// A whole table of ApplyCalm's would replace what the person typed inside it, since Codex reads both
// into one layer (app-server/src/config_manager.rs). So such a table goes setting by setting. Codex
// has no key for a name that holds a dot, so a table with one goes whole, with the person's in it.
function without(
  settings: Table,
  paths: readonly string[],
  tables: Tables,
): readonly (readonly [string, unknown])[] {
  return Object.entries(settings).flatMap(([key, value]) => {
    if (paths.some((path) => path === key || key.startsWith(`${path}.`))) return [];
    const inside = paths.flatMap((path) =>
      path.startsWith(`${key}.`) ? [path.slice(key.length + 1)] : [],
    );
    if (inside.length === 0) return [[key, value] as const];
    if (!isTable(value)) return [];
    if (Object.keys(value).some((name) => name.includes(".")))
      return [[key, whole(value, inside, tables[key])] as const];
    return without(value, inside, {}).map(([name, left]) => [`${key}.${name}`, left] as const);
  });
}

/** ApplyCalm's `settings` for a thread, without each one the person's arguments decide. */
export function withoutTyped(settings: Table, typed: TypedSettings, tables: Tables = {}): Table {
  const freed = Object.entries(HOLDS_BACK).flatMap(([feature, held]) =>
    isOn(typed, feature) ? held : [],
  );
  // ApplyCalm names each of the person's skills to switch it off.
  const skills = typed.get("skills.include_instructions") === "true";
  const more = skills ? ["skills.config", "skills.bundled"] : [];
  const compact = typed.has("experimental_compact_prompt_file") ? ["compact_prompt"] : [];
  const paths = [...typed.keys(), ...freed, ...more, ...compact];
  return Object.fromEntries(without(settings, paths, tables));
}
