// What each provider's tool starts with: the computer's own environment, and over it what the
// person set for the tool in Settings (ARCHITECTURE §3.3). Read anew for each start.
import { createHash } from "node:crypto";
import { splitArguments, type Typed, withVariables } from "@applycalm/harness-bridge/typed";
import type { ProviderId } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { HOME_VARIABLES, type SavedVariable, type ToolSetup } from "../shared/tool-setup.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { SecretUnreadable, type ToolSecrets } from "./tool-secrets.ts";

type Env = Readonly<Record<string, string>>;

interface Sources {
  /** The app's own environment, without the keys kept for Pi. */
  readonly env: Env;
  readonly settings: () => Settings;
  readonly secrets: Pick<ToolSecrets, "of" | "open">;
}

// Each names a folder a tool may keep its sign-in in.
const FOLDERS = ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA"];

const asRecord = (variables: readonly SavedVariable[], valueOf: (saved: SavedVariable) => string) =>
  Object.fromEntries(variables.map((saved) => [saved.name, valueOf(saved)]));

export function ownTools({ env, settings, secrets }: Sources) {
  const of = (provider: ProviderId): ToolSetup => settings().tools?.[provider] ?? {};

  const path = (provider: ProviderId): string | null =>
    (provider === "codex" ? settings().codexPath?.trim() : of(provider).path) || null;
  const home = (provider: ProviderId) => of(provider).home;

  /** The variables that go to the tool. The field for its folder takes the place of a variable. */
  const variablesOf = (provider: ProviderId) => {
    const { variables = [], home: folder } = of(provider);
    const named = folder === undefined ? undefined : HOME_VARIABLES[provider];
    return variables.filter(({ name }) => name !== named);
  };

  /** The value of a variable that names a folder. A start says when a saved one is unreadable. */
  const folderIn = (provider: ProviderId, { name, sensitive, value }: SavedVariable) => {
    if (!sensitive) return value;
    if (name !== HOME_VARIABLES[provider] && !FOLDERS.includes(name)) return undefined;
    try {
      return secrets.open(provider, name);
    } catch (error) {
      if (error instanceof SecretUnreadable) return undefined;
      throw error;
    }
  };

  const inHome = (provider: ProviderId, base: Env): Env => {
    const [folder, name] = [home(provider), HOME_VARIABLES[provider]];
    return folder === undefined || name === undefined
      ? base
      : withVariables(base, { [name]: folder });
  };

  const typed = (provider: ProviderId): Typed => {
    const args = splitArguments(of(provider).args ?? "");
    if (args === null) throw new Error("The launch arguments leave a quote open.");
    const valueOf = ({ name, value }: SavedVariable) => value ?? secrets.open(provider, name);
    return { args, variables: asRecord(variablesOf(provider), valueOf) };
  };

  return {
    /** The saves of these fields, so a sign-in pressed while one is written waits for it. */
    saving: oneAtATime(),
    /** The tool the person named, or null to look for it. */
    path,
    /** The tool's own folder, where the person named one. */
    home,
    /** The environment that says where the tool keeps itself. No other secret is opened for it. */
    placed: (provider: ProviderId): Env => {
      const said = variablesOf(provider).flatMap((saved) => {
        const value = folderIn(provider, saved);
        return value === undefined ? [] : [[saved.name, value] as const];
      });
      return inHome(provider, withVariables(env, Object.fromEntries(said)));
    },
    /** The arguments and variables typed for the tool. It throws `SecretUnreadable`. */
    typed,
    /** Whether any are, which opens no secret. */
    anyTyped: (provider: ProviderId) =>
      of(provider).args !== undefined || of(provider).variables !== undefined,
    /** Changes with what is typed for the tool, as its answers may. "" while nothing is. */
    mark: (provider: ProviderId): string => {
      const { args, variables } = of(provider);
      if (args === undefined && variables === undefined) return "";
      const typedNow = JSON.stringify([args, variables, secrets.of(provider)]);
      return createHash("sha256").update(typedNow).digest("hex");
    },
    /** The whole environment of the Codex in the person's own home. It throws `SecretUnreadable`. */
    codexEnv: (): Env => inHome("codex", withVariables(env, typed("codex").variables)),
  };
}

export type OwnTools = ReturnType<typeof ownTools>;
