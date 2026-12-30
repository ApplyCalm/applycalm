// Adds a setup to a provider, changes how it looks and removes it (T3_FEATURES, row 305). Each holds
// a name, a colour and what its tool starts with. A Codex one is an account (codex-accounts.ts).
import { randomUUID } from "node:crypto";
import { type ProviderId, providerOfKey } from "../shared/providers.ts";
import { withoutSetup as withoutLevelsOf } from "../shared/model-levels.ts";
import type { Settings } from "../shared/settings.ts";
import type { SetupAdd, SetupAdded, SetupLook } from "../shared/setup-calls.ts";
import { MAX_SETUPS, type Setup, setupNamed, setupsOf } from "../shared/setups.ts";
import type { ToolSaved } from "../shared/tool-calls.ts";
import { toolSetupOf } from "../shared/tool-setup.ts";
import {
  colourAccount,
  deleteAccountFolder,
  makeAccount,
  roomForAccount,
  withAccount,
} from "./codex-accounts.ts";
import type { KnownStore } from "./known-providers.ts";
import { saveTool, type ToolSetupServices } from "./tool-setup.ts";

export interface SetupServices extends ToolSetupServices {
  readonly known: Pick<KnownStore, "accountGone">;
  /** Reports what failed after a setup was saved. */
  readonly failed: (error: unknown) => void;
}

/**
 * Runs `save`, which puts the setup `id` in the settings and can fail after that too. Once the
 * settings hold it, it is added, as the person would add it once more on hearing that it was not.
 */
async function addedBy(
  { settings, failed }: Pick<SetupServices, "settings" | "failed">,
  id: string,
  save: () => Promise<ToolSaved>,
): Promise<SetupAdded> {
  try {
    const saved = await save();
    if (saved.kind !== "saved") return saved;
  } catch (error: unknown) {
    if (!setupNamed(settings(), id)) throw error;
    failed(error);
  }
  return { kind: "added", settings: settings(), id };
}

function withSetup(settings: Settings, provider: ProviderId, setup: Setup): Settings {
  if (setupsOf(settings, provider).length >= MAX_SETUPS)
    throw new Error(`Settings keep at most ${MAX_SETUPS} setups of one provider.`);
  return {
    ...settings,
    setups: [...(settings.setups ?? []), setup],
    // The agent menu shows these two only where the person asked for them.
    ...(provider === "pi" ? { piInPicker: true } : {}),
    ...(provider === "opencode" ? { directInPicker: true } : {}),
  };
}

/** Adds the account with its colour, and drops its folder again when the settings don't take it. */
async function addAccount(services: SetupServices, add: SetupAdd): Promise<SetupAdded> {
  const { data, settings, searchRoots } = services;
  const { home, ...tool } = add.tool;
  roomForAccount(settings());
  const named = { name: add.name, ...(home ? { home } : {}) };
  const made = await makeAccount(data, named, searchRoots.home);
  if (made.kind !== "made") return made;
  const { account } = made;
  const { colour = null } = add;
  // With nothing typed the account goes on with what Codex's own fields say (tool-setup.ts).
  const { provider: _codex, ...fields } = tool;
  const typed = Object.values(fields).some(
    (field) => (typeof field === "string" ? field.trim() : field).length > 0,
  );
  const listed = typed ? { ...account, tool: {} } : account;
  const adding = (current: Settings) =>
    colourAccount(withAccount(current, listed), { account: account.id, colour });
  try {
    if (typed)
      return await addedBy(services, account.id, () =>
        saveTool(services, { ...tool, setup: account.id }, adding),
      );
    await services.editSettings(adding);
    return { kind: "added", settings: settings(), id: account.id };
  } finally {
    if (!setupNamed(settings(), account.id)) await deleteAccountFolder(data, account.id);
  }
}

export async function addSetup(services: SetupServices, add: SetupAdd): Promise<SetupAdded> {
  const { provider } = add.tool;
  if (provider === "codex") return addAccount(services, add);
  const id = `${provider}-${randomUUID()}`;
  const { colour } = add;
  const setup = { id, name: add.name.trim(), ...(colour === undefined ? {} : { colour }) };
  return addedBy(services, id, () =>
    saveTool(services, { ...add.tool, setup: id }, (current) =>
      withSetup(current, provider, setup),
    ),
  );
}

/** The settings with a new name for an added setup, or with a new colour for any. */
export function changeLook(settings: Settings, look: SetupLook): Settings {
  const { id } = look;
  const { setups = [], ownColours = {} } = settings;
  if (providerOfKey(id) === "codex") throw new Error("Codex accounts have calls of their own.");
  const added = setupNamed(settings, id) !== undefined;
  if (added) {
    const changed = setups.map((setup) => {
      if (setup.id !== id) return setup;
      if ("name" in look) return { ...setup, name: look.name.trim() };
      const { colour: _before, ...rest } = setup;
      return look.colour === null ? rest : { ...rest, colour: look.colour };
    });
    return { ...settings, setups: changed };
  }
  if ("name" in look || providerOfKey(id) !== id) throw new Error("Settings lists no such setup.");
  const { [id]: _before, ...others } = ownColours;
  const { ownColours: _all, ...rest } = settings;
  const left = look.colour === null ? others : { ...others, [id]: look.colour };
  return Object.keys(left).length === 0 ? rest : { ...rest, ownColours: left };
}

/**
 * The settings without the setup `id`. What follows Settings goes back to the provider's own, and a
 * fallback agent on it, the time of its sign-in and the levels of its models go with it. An
 * application or a job search set to it keeps its pick, and its run ends and asks (run-agent.ts).
 */
function withoutSetup(settings: Settings, id: string): Settings {
  const { setups = [], agentSetup, fallback, signedIn, ...rest } = withoutLevelsOf(settings, id);
  const left = setups.filter((setup) => setup.id !== id);
  const { [id]: _time, ...times } = signedIn ?? {};
  return {
    ...rest,
    ...(left.length === 0 ? {} : { setups: left }),
    ...(agentSetup === undefined || agentSetup === id ? {} : { agentSetup }),
    ...(fallback === undefined || fallback.account === id ? {} : { fallback }),
    ...(signedIn === undefined ? {} : { signedIn: times }),
  };
}

/** Drops the encrypted values of `id`, whose tool `settings` still named, once `save` is done. */
async function dropValues(
  { secrets }: Pick<SetupServices, "secrets">,
  { settings, id }: { readonly settings: Settings; readonly id: string },
  save: Parameters<SetupServices["secrets"]["set"]>[2] & {},
): Promise<void> {
  const locked = toolSetupOf(settings, id).variables?.some(({ sensitive }) => sensitive) === true;
  // The file of all the values is left alone, and may be unreadable, where none of them goes.
  if (locked) await secrets.set(id, {}, save);
  else await save(() => {});
}

/** Removes the setup `id` with what was typed for it. Its tool and the tool's folder stay. */
export async function removeSetup(services: SetupServices, id: string): Promise<Settings> {
  const { settings, editSettings, known } = services;
  const current = settings();
  if (providerOfKey(id) === "codex" || !setupNamed(current, id))
    throw new Error("Settings lists no such setup.");
  await dropValues(services, { settings: current, id }, (stand) =>
    editSettings((now) => withoutSetup(now, id), stand),
  );
  known.accountGone(id);
  return settings();
}
