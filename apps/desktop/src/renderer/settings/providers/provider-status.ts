import type {
  ProviderId,
  ProviderOverview,
  ProvidersOverview,
  ToolKey,
} from "../../../shared/providers.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import type { ProviderStatus } from "./provider-words.ts";

/** Whether the providers' check is still running, failed, or answered. */
export type CheckPhase = "checking" | "failed" | "answered";

/** The providers' check while it runs, when it fails, and its answer. */
export type ProvidersRead = ProvidersOverview | "checking" | "failed";

/** Codex's own check, which reads its sign-in and models, while it runs and when it fails. */
export type CodexView = CodexOverview | "loading" | "failed";

/** What a tool that is here said of its sign-in, or of its key, and whether it is asked now. */
export interface SignInRead {
  readonly said?: "ready" | "signedOut" | "notSetUp";
  readonly asking: boolean;
}

/** The status of a tool that is here. It is only "found" when nobody could read its sign-in. */
export const signInStatus = ({ said, asking }: SignInRead) =>
  said ?? (asking ? ("checking" as const) : ("found" as const));

const UNREAD: SignInRead = { asking: false };

export function providerStatus(
  provider: ProviderOverview,
  phase: CheckPhase,
  signIn: SignInRead = UNREAD,
): ProviderStatus {
  if (phase === "checking") return "checking";
  if (phase === "failed") return "error";
  return provider.state === "found" ? signInStatus(signIn) : provider.state;
}

/** Codex's status comes from its own check, which also finds its tool, never from the list's. */
export function codexStatus(codex: CodexView): ProviderStatus {
  if (codex === "loading") return "checking";
  if (codex === "failed") return "error";
  if (codex.signInFileLocked === true) return "signInLocked";
  return codex.folderUnusable === true ? "folderUnusable" : codex.state;
}

/** What the list shows before the check answers: each provider, with nothing known. */
const unknown = (id: ProviderId, account: string | null): ProviderOverview => ({
  id,
  ...(account === null ? {} : { account }),
  state: "missing",
  version: "",
  binaryPath: null,
  foundIn: null,
  desktopApp: false,
  installable: false,
});

/** Whether `overview` is of the setup of `key`, its provider's own among them. */
export const isOverviewOf =
  (key: ToolKey) =>
  ({ id, account }: Pick<ProviderOverview, "id" | "account">): boolean =>
    (account ?? id) === key;

/** What `read` says of the provider's own setup, or of the one the person added as `account`. */
export function overviewOf(
  read: ProvidersRead,
  id: ProviderId,
  account: string | null = null,
): ProviderOverview {
  const nothing = unknown(id, account);
  if (read === "checking" || read === "failed") return nothing;
  return read.providers.find(isOverviewOf(account ?? id)) ?? nothing;
}

/**
 * The version Codex gave in `view`, or none yet. The person's own Codex shows what the look for
 * tools found until then. An account can run another program, so it shows no version of that one.
 */
export const codexVersion = (view: CodexView, found: string, account: string | undefined): string =>
  (typeof view === "string" ? undefined : view.version) ?? (account === undefined ? found : "");
