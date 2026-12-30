import { existsSync } from "node:fs";
import { readFile, rename } from "node:fs/promises";
import { writePrivateFile } from "@applycalm/core/private-file";
import {
  firstSupportedLanguage,
  isSettings,
  parseSettings,
  type LoadedSettings,
  type Settings,
  type SettingsChange,
} from "../shared/settings.ts";
import { keptProfiles } from "../shared/browser-profiles.ts";
import { choicesOf, madeChoices } from "../shared/choices.ts";
import { withMenuModels } from "../shared/menu-models.ts";
import { withoutSetup } from "../shared/model-levels.ts";
import { isMissing } from "./file-errors.ts";

/** The file's value, or undefined when it is not JSON at all. */
function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** What the settings file holds: the settings, or why it holds none the app can use. */
async function savedIn(file: string): Promise<Settings | "missing" | "damaged"> {
  try {
    const value = jsonOf(await readFile(file, "utf8"));
    return isSettings(value) ? parseSettings(value) : "damaged";
  } catch (error) {
    if (!isMissing(error)) throw error;
    return "missing";
  }
}

const firstSettings = (systemLanguages: readonly string[]): Settings => ({
  language: firstSupportedLanguage(systemLanguages),
  appearance: "system",
});

/** The saved settings, or those of a first start, for a reader that leaves a damaged file alone. */
export async function peekSettings(
  file: string,
  systemLanguages: readonly string[],
): Promise<Settings> {
  const saved = await savedIn(file);
  return typeof saved === "string" ? firstSettings(systemLanguages) : saved;
}

/** Where a damaged `file` goes: a name of its own, as one set aside before may be all the person has. */
function freeAside(file: string): string {
  const named = (end: string) => file.replace(/\.json$/, `.damaged${end}.json`);
  let [aside, next] = [named(""), 2];
  for (; existsSync(aside); next += 1) aside = named(`-${next}`);
  return aside;
}

/**
 * The saved settings. Before the first save, the language follows the system and the appearance
 * follows the system's. A file the app cannot read is renamed, kept for the person, and the app
 * starts from those defaults, as the owner chose on 2026-12-01.
 */
export async function readSettings(
  file: string,
  systemLanguages: readonly string[],
): Promise<LoadedSettings> {
  const saved = await savedIn(file);
  if (typeof saved !== "string") return { settings: saved };
  const settings = firstSettings(systemLanguages);
  if (saved === "missing") return { settings };
  const setAside = freeAside(file);
  await rename(file, setAside);
  return { settings, setAside };
}

/**
 * Writes the whole file beside the old one and flushes it to the disk, then swaps it in, so a
 * crash or a power cut never leaves half a file.
 */
export async function writeSettings(file: string, settings: Settings): Promise<void> {
  const next = `${file}.next`;
  await writePrivateFile(next, `${JSON.stringify(settings, null, 2)}\n`, { flush: true });
  await rename(next, file);
}

export interface SettingsKeeper {
  readonly current: () => Settings;
  readonly recipientRevision: () => number;
  /** Which time recordings are on, a new number each time they go off, or nothing while they are. */
  readonly recordsTab: () => number | undefined;
  readonly change: (change: SettingsChange) => Promise<Settings>;
  /**
   * Saves what `apply` makes of the settings, in turn with the changes. The same settings, unsaved.
   * `apply` may first save what must stand before them, but edits no settings, as that edit would
   * wait for this one. `stand` runs in the step in which the saved ones become the current ones.
   */
  readonly edit: (
    apply: (current: Settings) => Settings | Promise<Settings>,
    stand?: () => void,
  ) => Promise<Settings>;
  /** From now on `heard` runs each time saved settings became the current ones. */
  readonly onSaved: (heard: () => void) => void;
}

function trimmedOptional(
  incoming: string | undefined,
  current: string | undefined,
): string | undefined {
  if (incoming === undefined) return current;
  const clean = incoming.trim();
  return clean === "" ? undefined : clean;
}

function offMenuAfter({ offMenu = [] }: Settings, { menu }: SettingsChange) {
  if (menu === undefined) return offMenu;
  const others = offMenu.filter((id) => id !== menu.provider);
  return menu.shown ? others : [...others, menu.provider];
}

/** Whether the app listens for phones and for outside agents, which no change of these settings turns. */
const keptListening = ({ phones, outsideAgents }: Settings) => ({
  ...(phones === undefined ? {} : { phones }),
  ...(outsideAgents === undefined ? {} : { outsideAgents }),
});

/** The setups the person added and how each one looks, and the levels of models, with calls of their own. */
const keptSetups = ({
  codexAccounts,
  codexAccount,
  ownCodex,
  setups,
  ownColours,
  levels,
}: Settings) => ({
  ...(levels === undefined ? {} : { levels }),
  ...(codexAccounts === undefined ? {} : { codexAccounts }),
  ...(codexAccount === undefined ? {} : { codexAccount }),
  ...(ownCodex === undefined ? {} : { ownCodex }),
  ...(setups === undefined ? {} : { setups }),
  ...(ownColours === undefined ? {} : { ownColours }),
});

/** Whether `change` is Reset of the person's own Codex, which takes its levels along. */
const resetsCodex = ({ codexModel, codexEffort, codexServiceTier }: SettingsChange) =>
  codexModel === "" && codexEffort === "" && codexServiceTier === "";

/**
 * Whether the Agent menu keeps Pi and OpenCode. One taken out while it is the usual agent is noted,
 * so another pick doesn't bring it back.
 */
function inPicker(current: Settings, change: SettingsChange, usual: Settings | SettingsChange) {
  const pi = change.piInPicker ?? current.piInPicker;
  const direct = change.directInPicker ?? current.directInPicker;
  return {
    ...(pi === true || (pi === false && usual.piModel) ? { piInPicker: pi } : {}),
    ...(direct === true || (direct === false && usual.openCode) ? { directInPicker: direct } : {}),
  };
}

/** The tools that run with the person's own setup, each as its own yes left it. */
function ownSetups(current: Settings, change: SettingsChange) {
  const ownSetup = change.ownSetup ?? current.ownSetup;
  const ownSetupTools = change.ownSetupTools ?? current.ownSetupTools ?? [];
  return {
    ...(ownSetup === undefined ? {} : { ownSetup }),
    ...(ownSetupTools.length === 0 ? {} : { ownSetupTools }),
  };
}

export function mergeSettings(current: Settings, change: SettingsChange): Settings {
  const codexPath = trimmedOptional(change.codexPath, current.codexPath);
  const codexModel = trimmedOptional(change.codexModel, current.codexModel);
  const codexEffort = trimmedOptional(change.codexEffort, current.codexEffort);
  const codexServiceTier = trimmedOptional(change.codexServiceTier, current.codexServiceTier);
  // A new agent takes the place of the one before, whichever provider either is from.
  const agent = change.piModel || change.openCode || change.cliModel ? change : current;
  const { openCode, piModel, cliModel, agentSetup } = agent;
  const piEffort = change.piModel ? change.piEffort : current.piEffort;
  const cliEffort = change.cliModel ? change.cliEffort : current.cliEffort;
  const digits = change.digits ?? current.digits;
  const activity = change.activity ?? current.activity;
  const browserLook = change.browserLook ?? current.browserLook;
  const notices = change.notices ?? current.notices;
  const keepAwake = change.keepAwake ?? current.keepAwake;
  const settleAfterDays = change.settleAfterDays ?? current.settleAfterDays;
  const followUpAfterDays = change.followUpAfterDays ?? current.followUpAfterDays;
  const weeklyGoal = change.weeklyGoal ?? current.weeklyGoal;
  const { toldItStays, signedIn, signedOut, tools } = current;
  const fallback = change.fallback === undefined ? current.fallback : change.fallback;
  const menuModels = withMenuModels(current.menuModels, change.menuModels);
  const offMenu = offMenuAfter(current, change);
  const setup = change.setup ?? current.setup;
  return {
    language: change.language ?? current.language,
    appearance: change.appearance ?? current.appearance,
    ...madeChoices(current),
    ...madeChoices(change),
    ...(digits === undefined ? {} : { digits }),
    ...(menuModels === undefined ? {} : { menuModels }),
    ...(setup === undefined || setup === "done" ? {} : { setup }),
    ...(activity === undefined ? {} : { activity }),
    ...(browserLook === undefined ? {} : { browserLook }),
    ...keptProfiles(current),
    ...(notices === undefined ? {} : { notices }),
    ...(keepAwake === undefined ? {} : { keepAwake }),
    ...(settleAfterDays === undefined ? {} : { settleAfterDays }),
    ...(followUpAfterDays === undefined ? {} : { followUpAfterDays }),
    ...(weeklyGoal === undefined ? {} : { weeklyGoal }),
    ...keptListening(current),
    ...(toldItStays === undefined ? {} : { toldItStays }),
    ...(signedIn === undefined ? {} : { signedIn }),
    ...(signedOut === undefined ? {} : { signedOut }),
    ...keptSetups(resetsCodex(change) ? withoutSetup(current, "codex") : current),
    ...(offMenu.length > 0 ? { offMenu } : {}),
    ...(tools === undefined ? {} : { tools }),
    ...(agentSetup === undefined ? {} : { agentSetup }),
    ...inPicker(current, change, agent),
    ...(piModel === undefined ? {} : { piModel }),
    ...(piModel && piEffort ? { piEffort } : {}),
    ...(openCode === undefined ? {} : { openCode }),
    ...(cliModel === undefined ? {} : { cliModel }),
    ...(cliModel && cliEffort ? { cliEffort } : {}),
    ...(fallback ? { fallback } : {}),
    ...ownSetups(current, change),
    ...(codexPath === undefined ? {} : { codexPath }),
    ...(codexModel === undefined ? {} : { codexModel }),
    ...(codexEffort === undefined ? {} : { codexEffort }),
    ...(codexServiceTier === undefined ? {} : { codexServiceTier }),
  };
}

/**
 * Applies changes one at a time, each to the settings the change before it left, and saves each
 * before the next begins. A change that cannot be saved is not kept. Its error reaches its own
 * caller, and the next change still runs.
 */
export function settingsKeeper(file: string, initial: Settings): SettingsKeeper {
  let settings = initial;
  let revision = 0;
  let recordingsOff = 0;
  const hearing: (() => void)[] = [];
  let last: Promise<unknown> = Promise.resolve();
  const save: SettingsKeeper["edit"] = async (apply, stand = () => {}) => {
    const next = await apply(settings);
    if (next === settings) {
      stand();
      return settings;
    }
    // Settings the schema refuses would be set aside at the next start, with all the rest.
    if (!isSettings(next))
      throw new Error("The settings do not fit their schema, so they were not saved.");
    await writeSettings(file, next);
    // Switching back must not revive a question from the previous visit to that account.
    if (
      next.codexAccount !== settings.codexAccount ||
      next.agentSetup !== settings.agentSetup ||
      next.piModel !== settings.piModel ||
      next.cliModel !== settings.cliModel ||
      next.openCode?.model !== settings.openCode?.model
    )
      revision += 1;
    // Switching back on must not go on with a recording the person had ended.
    if (choicesOf(settings).recordTab && !choicesOf(next).recordTab) recordingsOff += 1;
    settings = next;
    stand();
    for (const heard of hearing) heard();
    return next;
  };
  const inTurn: SettingsKeeper["edit"] = (apply, stand) => {
    const run = () => save(apply, stand);
    const result = last.then(run, run);
    last = result;
    return result;
  };
  return {
    current: () => settings,
    recipientRevision: () => revision,
    recordsTab: () => (choicesOf(settings).recordTab ? recordingsOff : undefined),
    change: (change) => inTurn((current) => mergeSettings(current, change)),
    edit: inTurn,
    onSaved: (heard) => {
      hearing.push(heard);
    },
  };
}
