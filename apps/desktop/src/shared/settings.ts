// The person's interface settings, shared by the main process and the page.
import { Schema } from "effect";

export const LanguageSchema = Schema.Literals(["en", "ar"]);
export const AppearanceSchema = Schema.Literals(["light", "dark", "system"]);
export const LANGUAGES = LanguageSchema.literals;
export const APPEARANCES = AppearanceSchema.literals;
const SafeSingleLine = (max: number) =>
  Schema.String.check(Schema.isMaxLength(max), Schema.isPattern(/^[^\0\r\n]*$/));

export const SettingsSchema = Schema.Struct({
  language: LanguageSchema,
  appearance: AppearanceSchema,
  /** Explicit user opt-out from Codex lockdown (ARCHITECTURE §3.3). Off by default. */
  ownSetup: Schema.optionalKey(Schema.Boolean),
  /** Optional custom path to the Codex CLI executable. Empty/omitted uses `codex` on PATH. */
  codexPath: Schema.optionalKey(SafeSingleLine(1024)),
  /** Optional model override for Codex runs. Empty/omitted uses Codex's own config or default. */
  codexModel: Schema.optionalKey(SafeSingleLine(200)),
  /** The reasoning effort and speed runs ask for. Omitted, Codex uses its config's or the model's. */
  codexEffort: Schema.optionalKey(SafeSingleLine(40)),
  codexServiceTier: Schema.optionalKey(SafeSingleLine(40)),
});

/** The settings the app runs with, and where it set aside a settings file it could not read. */
export const LoadedSettingsSchema = Schema.Struct({
  settings: SettingsSchema,
  setAside: Schema.optionalKey(Schema.String),
});

/** One choice the page asks to change. The main process merges it into the saved settings. */
export const SettingsChangeSchema = Schema.Struct({
  language: Schema.optionalKey(LanguageSchema),
  appearance: Schema.optionalKey(AppearanceSchema),
  ownSetup: Schema.optionalKey(Schema.Boolean),
  codexPath: Schema.optionalKey(SafeSingleLine(1024)),
  codexModel: Schema.optionalKey(SafeSingleLine(200)),
  codexEffort: Schema.optionalKey(SafeSingleLine(40)),
  codexServiceTier: Schema.optionalKey(SafeSingleLine(40)),
});

export type Language = typeof LanguageSchema.Type;
export type Appearance = typeof AppearanceSchema.Type;
export type Settings = typeof SettingsSchema.Type;
export type SettingsChange = typeof SettingsChangeSchema.Type;
export type LoadedSettings = typeof LoadedSettingsSchema.Type;
export type Direction = "ltr" | "rtl";

const SOURCE_LANGUAGE: Language = "en";

/** Throws when the value is not a whole, known set of settings. */
export const parseSettings = Schema.decodeUnknownSync(SettingsSchema);
export const parseLoadedSettings = Schema.decodeUnknownSync(LoadedSettingsSchema);
export const isSettings = Schema.is(SettingsSchema);

export function directionOf(language: Language): Direction {
  return language === "ar" ? "rtl" : "ltr";
}

function supported(tag: string): Language | undefined {
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === base);
}

/** The interface language follows the system's (ARCHITECTURE §12.1), or English when none fits. */
export function firstSupportedLanguage(systemLanguages: readonly string[]): Language {
  for (const tag of systemLanguages) {
    const language = supported(tag);
    if (language !== undefined) return language;
  }
  return SOURCE_LANGUAGE;
}

export function appliedAppearance(appearance: Appearance, systemIsDark: boolean): "light" | "dark" {
  if (appearance !== "system") return appearance;
  return systemIsDark ? "dark" : "light";
}
