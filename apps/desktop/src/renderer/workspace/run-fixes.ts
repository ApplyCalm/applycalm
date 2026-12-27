// What settles the end of a run, or an import the agent refused, where the app has a way to do it.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { RefusedReason } from "../../shared/import.ts";
import type { ProviderId } from "../../shared/providers.ts";
import type { RunEnd } from "../preview/run-end.ts";

export type Fix =
  /** The provider's page in Settings, whose first row installs it. */
  | { readonly kind: "install"; readonly provider: ProviderId }
  /** The provider's page in Settings, or that of an account the person added to it. */
  | { readonly kind: "open"; readonly provider: ProviderId; readonly account?: string }
  /** Another agent, or another model or level of this one, in the agent menu. */
  | { readonly kind: "agent" }
  | { readonly kind: "menu" }
  /** The page that adds a CV. */
  | { readonly kind: "addCv" };

interface Ended {
  /** Whether the agent menu is on the page. An import runs with the agent Settings names. */
  readonly menu: boolean;
  readonly cli?: CliProvider | undefined;
  readonly account?: string | undefined;
}

type FixesOf = (ended: Ended) => readonly Fix[];

const AGENT: Fix = { kind: "agent" };
const onlyAgent: FixesOf = () => [AGENT];
const onlyMenu: FixesOf = () => [{ kind: "menu" }];
/** The person's own Codex, whose page has Add account: a new account starts with a clean folder. */
const ownCodex: FixesOf = () => [{ kind: "open", provider: "codex" }, AGENT];
/** The page of the account that ran, which says what became of it. */
const openOf = (provider: ProviderId, { account }: Ended): Fix => ({
  kind: "open",
  provider,
  ...(account === undefined ? {} : { account }),
});
const thatAccount =
  (provider: ProviderId): FixesOf =>
  (ended) => [openOf(provider, ended), AGENT];

/** Another level: in the agent menu, or on the page of the account an import runs with. */
const levelOf =
  (provider: ProviderId): FixesOf =>
  (ended) =>
    ended.menu ? [{ kind: "menu" }] : [openOf(provider, ended)];

const FIXES: Partial<Record<RunEnd | RefusedReason, FixesOf>> = {
  noCv: () => [{ kind: "addCv" }],
  codexMissing: () => [{ kind: "install", provider: "codex" }, AGENT],
  // An added account can have a path of its own, which its page shows.
  cliMissing: ({ cli, ...ended }) => {
    if (cli === undefined) return [AGENT];
    return ended.account === undefined
      ? [{ kind: "install", provider: cli }, AGENT]
      : thatAccount(cli)(ended);
  },
  cliFailed: (ended) => (ended.cli === undefined ? [AGENT] : thatAccount(ended.cli)(ended)),
  piFailed: thatAccount("pi"),
  openCodeFailed: thatAccount("opencode"),
  signInLocked: ownCodex,
  serverName: ownCodex,
  folderUnusable: ownCodex,
  homeChanged: thatAccount("codex"),
  accountFolderChanged: thatAccount("codex"),
  accountRemoved: onlyAgent,
  piEffort: levelOf("pi"),
  openCodeEffort: levelOf("opencode"),
  cliEffort: (ended) => (ended.cli === undefined ? [AGENT] : levelOf(ended.cli)(ended)),
  // The same model meets the same limit until it resets, and another agent does not.
  usageLimit: onlyAgent,
  modelNotListed: onlyMenu,
  piPictures: onlyMenu,
  picturesUnsupported: onlyMenu,
  // These agents can't search for this job, and another one can.
  cliLink: onlyAgent,
  piLink: onlyAgent,
  tinyfishKey: onlyAgent,
  openCodeSearch: onlyAgent,
  noResults: onlyAgent,
};

export function fixesOf(reason: RunEnd | RefusedReason, ended: Ended): readonly Fix[] {
  return FIXES[reason]?.(ended) ?? [];
}
