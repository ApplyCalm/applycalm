// Settings' check of a Codex account, and its sign-out, which the check confirms.
import { type CodexAccountRef, showsDetails } from "../shared/settings.ts";
import type {
  CodexLoginTargetSchema,
  CodexOverview,
  CodexSignOutResult,
} from "../shared/settings-info.ts";
import { accountEnv, defaultAliases, ownFolderHolds } from "./codex-accounts.ts";
import { folderOf, forgetDetails, homePath, signOutFolderOf } from "./codex-sessions.ts";
import {
  checkAccount,
  homeChangedOverview,
  noFolderOverview,
  runCodexSignOut,
  unavailableOverview,
} from "./codex-settings.ts";
import { PROVIDERS } from "./provider-catalog.ts";
import { findTool } from "./provider-find.ts";
import type { SettingsInfoServices } from "./settings-ipc.ts";
import { SecretUnreadable } from "./tool-secrets.ts";
import type { ToolReading } from "./own-tools.ts";

/** Codex's environment in `account`'s home, the person's own when null, checked just before use. */
export const envOf = (
  services: Pick<SettingsInfoServices, "data" | "settings" | "tools">,
  account: CodexAccountRef,
) =>
  accountEnv(services.data, services.settings(), account, services.tools.for(account).codexEnv());

/** The Codex Settings and the runs of `account` use: the path the person set, or one ApplyCalm finds. */
export function codexConfig(
  services: Pick<SettingsInfoServices, "settings" | "searchRoots"> & {
    readonly tools: Pick<ToolReading, "for">;
  },
  account: CodexAccountRef,
) {
  const configuredPath = services.tools.for(account).path("codex");
  const selectedModel = services.settings().codexModel?.trim() || null;
  const found = findTool(PROVIDERS.codex, services.searchRoots, configuredPath);
  return { binaryPath: found?.path ?? null, configuredPath, selectedModel };
}

/** What each start of Codex from Settings takes. It throws `SecretUnreadable`. */
export const startOf = (
  services: Pick<SettingsInfoServices, "settings" | "searchRoots" | "tools" | "runsDir">,
  account: CodexAccountRef,
) => ({
  binaryPath: codexConfig(services, account).binaryPath,
  args: services.tools.for(account).typed("codex").args,
  runsDir: services.runsDir,
});

/**
 * A default folder ApplyCalm can't use, with the sign-in Codex still reads there. Removing a sign-in
 * needs no new file, so Settings can still clear it.
 */
function folderUnusable(
  cfg: ReturnType<typeof codexConfig>,
  checked: CodexOverview,
): CodexOverview {
  const { signedIn, accountKind, defaultId, defaultAliases: aliases } = checked;
  return {
    ...noFolderOverview(cfg),
    signedIn,
    accountKind,
    ...(defaultId === undefined ? {} : { defaultId }),
    ...(aliases === undefined ? {} : { defaultAliases: aliases }),
  };
}

interface Verification {
  readonly signal?: AbortSignal;
  readonly home?: string | undefined;
  readonly signingOut?: boolean;
}

/** What a check of a Codex needs of the app. */
export type CheckServices = Pick<
  SettingsInfoServices,
  "data" | "settings" | "tools" | "searchRoots" | "runsDir" | "quitting"
> & { readonly signIns: Pick<SettingsInfoServices["signIns"], "sessions"> };

async function checkedOverview(
  services: CheckServices,
  account: CodexAccountRef,
  verification?: Verification,
) {
  const cfg = codexConfig(services, account);
  // One reading for the whole check, so its folder, variables and arguments belong together.
  const now = services.tools.now().for(account);
  const env = await accountEnv(services.data, services.settings(), account, now.codexEnv());
  const signingOut = verification?.signingOut === true;
  const usable = env && !signingOut ? await folderOf(env) : undefined;
  // Codex's own read confirms a sign-out, and finds a sign-in to clear from a default folder that
  // takes no new file.
  const relaxed = signingOut || (account === null && !usable);
  const lookup = relaxed ? signOutFolderOf : folderOf;
  const folder = relaxed ? env && (await signOutFolderOf(env)) : usable;
  const held = await ownFolderHolds(services.data, services.settings(), account);
  if (!env || !folder || !held) return noFolderOverview(cfg, account, held);
  const unavailable = account === null ? unavailableOverview : homeChangedOverview;
  if (verification?.home && folder.home !== verification.home) return unavailable(cfg);
  if (account !== null && env["CODEX_HOME"] !== folder.home) return homeChangedOverview(cfg);
  const homeStillMatches = async () => {
    if (account !== null) return (await envOf(services, account))?.["CODEX_HOME"] === folder.home;
    const current = await lookup(env);
    return current?.home === folder.home && current.missing === folder.missing;
  };
  const { CODEX_HOME: _home, ...profile } = env;
  const checked = await checkAccount(services.signIns.sessions, folder.home, account, {
    // Codex reports the profile path without resolving links when it chooses the default itself.
    expectedHome: folder.missing ? homePath(env) : folder.home,
    homeStillMatches,
    ...cfg,
    env: folder.missing ? profile : { ...env, CODEX_HOME: folder.home },
    args: now.typed("codex").args,
    runsDir: services.runsDir,
    details: showsDetails(services.settings(), account),
    signal: verification?.signal ?? services.quitting,
  });
  if (!checked || checked.state === "homeChanged" || !(await homeStillMatches()))
    return verification?.home ? unavailable(cfg) : homeChangedOverview(cfg);
  const id = account === null ? services.signIns.sessions.defaultId(folder.home) : undefined;
  const found = relaxed && !signingOut ? folderUnusable(cfg, checked) : checked;
  const overview = id === undefined ? found : { ...found, defaultId: id };
  if (!services.settings().codexAccounts?.length) return overview;
  // A broken default folder has no usable login to share with an account.
  const own =
    account === null ? folder.home : (await folderOf(services.tools.placed("codex")))?.home;
  if (own === undefined) return overview;
  const aliases = await defaultAliases(services.data, services.settings(), own);
  return { ...overview, defaultAliases: aliases };
}

/** What Settings shows of `account`, checked now. */
export async function overviewOf(
  ...asked: Parameters<typeof checkedOverview>
): Promise<CodexOverview> {
  const [services, account] = asked;
  const { details, ...overview } = await checkedOverview(...asked).catch((error: unknown) => {
    // The page says which value it is, and nothing read before holds for a Codex that can't start.
    if (error instanceof SecretUnreadable)
      return { ...unavailableOverview(codexConfig(services, account)), details: undefined };
    throw error;
  });
  // A check takes seconds, and its email and plan go only while the person's yes still stands.
  if (details === undefined || !showsDetails(services.settings(), account)) return overview;
  return { ...overview, details };
}

export async function signOutOf(
  services: SettingsInfoServices,
  { account, defaultId }: typeof CodexLoginTargetSchema.Type,
): Promise<CodexSignOutResult> {
  try {
    return await services.signIns.signOut(async (signal): Promise<CodexSignOutResult> => {
      await services.tools.saving.idle();
      const cfg = codexConfig(services, account);
      const env = await envOf(services, account);
      if (env === undefined) return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const folder = await signOutFolderOf(env);
      if (!folder || folder.missing)
        return account === null
          ? { kind: "failed", overview: folder ? unavailableOverview(cfg) : noFolderOverview(cfg) }
          : { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const home = folder.home;
      if (account === null && services.signIns.sessions.defaultId(home) !== defaultId)
        return { kind: "failed", overview: await overviewOf(services, account, { signal, home }) };
      if (account !== null && env["CODEX_HOME"] !== home)
        return { kind: "homeChanged", overview: homeChangedOverview(cfg) };
      const result = await services.signIns.sessions.signOut(
        home,
        async (): Promise<CodexSignOutResult> => {
          // The page said so when it could not save this, and the person is signed out all the same.
          await Promise.allSettled([forgetDetails(services, account)]);
          const confirmed = await runCodexSignOut(
            {
              ...startOf(services, account),
              env: { ...env, CODEX_HOME: home },
              signal,
            },
            home,
          );
          await services.signInChanged("codex", account, "signedOut");
          if (signal.aborted) return { kind: "failed" };
          // A fresh process checks the saved login without waiting for unrelated model catalogs.
          const checked = await overviewOf(services, account, { signal, home, signingOut: true });
          if (account === null && checked.state === "error" && !checked.defaultId) {
            const current = await overviewOf(services, account);
            return { kind: "failed", overview: current.signedIn ? current : checked };
          }
          if (checked.state === "homeChanged") return { kind: "homeChanged", overview: checked };
          // A Codex that changed or went before the check can't confirm the sign-out, but the page still
          // shows the Codex there is now.
          const cleared =
            checked.binaryPath === cfg.binaryPath &&
            (checked.state === "signedOut" ||
              (checked.state === "ready" && checked.accountKind === null));
          const kind = confirmed && cleared ? "signedOut" : "failed";
          // Settings then shows what a check finds, which names a folder that takes no new file.
          if (await folderOf(env)) return { kind, overview: checked };
          // The reply can be lost after Codex removes the login, which the page reads from a signed-out
          // check that the folder overview no longer shows.
          if (account === null)
            return {
              kind: cleared ? "signedOut" : "failed",
              overview: folderUnusable(cfg, checked),
            };
          return { kind, overview: await overviewOf(services, account, { signal }) };
        },
      );
      return result === "busy" ? { kind: "busy" } : result;
    });
  } catch {
    // A Codex error can quote account details.
    return { kind: "failed" };
  }
}
