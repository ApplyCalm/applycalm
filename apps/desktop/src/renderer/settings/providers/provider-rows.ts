// The list's rows, and the one rule for what a row and its page say while a check runs.
import { PROVIDER_IDS, type ProviderId, type ToolKey } from "../../../shared/providers.ts";
import { type AccountColour, colourOf } from "../../../shared/account-look.ts";
import { type NamedSetup, setupsOf } from "../../../shared/setups.ts";
import { toolRead } from "./last-answers.ts";
import {
  type CheckPhase,
  codexStatus,
  codexVersion,
  type CodexView,
  overviewOf,
  providerStatus,
  type ProvidersRead,
} from "./provider-status.ts";
import type { ProviderStatus } from "./provider-words.ts";
import type { ProvidersSectionProps } from "./ProvidersSection.tsx";
import type { ToolModels } from "./tool-models.ts";

/** What the list says about one provider, or about one of the setups the person added to it. */
export interface ProviderRow {
  readonly id: ProviderId;
  readonly account?: { readonly id: string; readonly name: string } | undefined;
  /** The colour the person gave this one, to tell it from the provider's others. */
  readonly colour?: AccountColour | undefined;
  readonly version: string;
  /** The program behind the row, or null until its own check read one. */
  readonly path: string | null;
  readonly status: ProviderStatus;
  /** What the last check said, while a new one of this row runs. */
  readonly last?: ProviderStatus | undefined;
}

/** The row's own key: the account's id, or the provider's. */
export const rowKey = (row: ProviderRow) => row.account?.id ?? row.id;

/** The address after "settings/" of a row's own page. */
export const placeOf = ({ id, account }: ProviderRow): string =>
  account === undefined ? id : `${id}/${account.id}`;

/** What the rows are made of. */
export type Checked = Pick<
  ProvidersSectionProps,
  | "read"
  | "installations"
  | "last"
  | "added"
  | "codex"
  | "accounts"
  | "notices"
  | "signingIn"
  | "signingOut"
> & { readonly models?: Pick<ToolModels, "signIn"> | undefined };

function phaseOf(read: ProvidersRead): CheckPhase {
  if (read === "checking") return "checking";
  return read === "failed" ? "failed" : "answered";
}

/** The setups the person added to a provider other than Codex. */
export const addedOf = ({ added = {} }: Pick<Checked, "added">, id: ProviderId) =>
  setupsOf(added.setups === undefined ? {} : { setups: added.setups }, id);

/** The check of one setup of a provider: this visit's answer, or the last one until it comes. */
export const readOf = (
  { installations, last, read }: Pick<Checked, "read" | "installations" | "last">,
  id: ProviderId,
  account: string | null = null,
) => toolRead(installations?.(account ?? id)?.read ?? read, last?.toolOf(account ?? id));

/**
 * What the list and the page say of a tool. The last answer stays until the tool's own new one, but
 * for "Not answering", which may be over by now.
 */
export function toolState(props: Checked, id: ProviderId, account: string | null = null) {
  const read = readOf(props, id, account);
  const provider = overviewOf(read, id, account);
  const asking = props.installations?.(account ?? id)?.asking ?? props.read === "checking";
  const waits = asking && (props.last === undefined || provider.state === "error");
  const phase = waits ? "checking" : phaseOf(read);
  const signIn = props.models?.signIn(account ?? id);
  const before = providerStatus(provider, phaseOf(read), signIn);
  const pending = asking || (provider.state === "found" && signIn?.asking === true);
  return {
    read,
    provider,
    phase,
    status: providerStatus(provider, phase, signIn),
    // A tool nobody knew anything of has no last answer.
    last: pending && before !== "checking" ? before : undefined,
  };
}

/**
 * A Codex row's check, by the row's key. A sign-in or sign-out under way makes the last one old,
 * and only a new check settles which account a key without an answer left there.
 */
export function codexState(props: Checked, key: string) {
  const { accounts, last, notices } = props;
  const now = key === "codex" ? props.codex : (accounts.views[key] ?? "loading");
  const changing = props.signingIn === key || props.signingOut === key;
  const settled = now !== "loading" || changing || notices[key] === "keyUnconfirmed";
  const kept = settled ? undefined : last?.codexOf(key);
  const view: CodexView = kept === undefined || kept.state === "error" ? now : kept;
  return { view, status: codexStatus(view), last: kept && codexStatus(kept) };
}

const readBy = (view: CodexView) => (typeof view === "string" ? undefined : view);

/** The rows of a provider other than Codex: its own, then each setup the person added to it. */
function toolRows(props: Checked, id: ProviderId): ProviderRow[] {
  const row = (account: string | null) => {
    const { provider, status, last } = toolState(props, id, account);
    return { id, version: provider.version, path: provider.binaryPath, status, last };
  };
  const added = addedOf(props, id);
  const own = props.added?.ownColours?.[id];
  const colour = added.length === 0 || !own ? undefined : colourOf({ colour: own });
  const rowOf = (setup: NamedSetup): ProviderRow => ({
    ...row(setup.id),
    account: { id: setup.id, name: setup.name },
    colour: colourOf(setup),
  });
  return [{ ...row(null), colour }, ...added.map(rowOf)];
}

/** The setups of every provider but Codex whose tool is on this computer, each by its key. */
export const toolsHere = (props: Checked): readonly ToolKey[] =>
  PROVIDER_IDS.filter((id) => id !== "codex").flatMap((id) =>
    [null, ...addedOf(props, id).map((setup) => setup.id)].flatMap((account) =>
      toolState(props, id, account).provider.state === "found" ? [account ?? id] : [],
    ),
  );

/** Each provider's row, with the setups the person added after its own. */
export function rowsOf(props: Checked): ProviderRow[] {
  const { accounts } = props;
  return PROVIDER_IDS.flatMap((id): ProviderRow[] => {
    if (id !== "codex") return toolRows(props, id);
    const { version, binaryPath } = overviewOf(readOf(props, id), id);
    const row = (key: string) => {
      const { view, status, last } = codexState(props, key);
      const now = readBy(view);
      // Another account can run another program than the person's own Codex.
      const path = now === undefined && key === "codex" ? binaryPath : (now?.binaryPath ?? null);
      const account = key === "codex" ? undefined : key;
      return { id, version: codexVersion(view, version, account), path, status, last };
    };
    const colour = accounts.list.length === 0 ? undefined : colourOf(accounts.own);
    const added = accounts.list.map((account): ProviderRow => ({
      ...row(account.id),
      account: { id: account.id, name: account.name },
      colour: colourOf(account),
    }));
    return [{ ...row("codex"), colour }, ...added];
  });
}

/** What the header says: a row shows an old answer, a check runs with none, or how old they are. */
export function headerState(rows: readonly ProviderRow[]): "updating" | "checking" | "checked" {
  if (rows.some(({ last, status }) => last !== undefined && status !== "checking"))
    return "updating";
  return rows.some(({ status }) => status === "checking") ? "checking" : "checked";
}

function timeOf(checkedAt: string | undefined): readonly number[] {
  const time = checkedAt === undefined ? Number.NaN : Date.parse(checkedAt);
  return Number.isNaN(time) ? [] : [time];
}

/** When the newest answer on the page came, or undefined while none has, or with no date. */
export function newestCheck(props: Checked): Date | undefined {
  const each = PROVIDER_IDS.flatMap((id) => [
    readOf(props, id),
    ...addedOf(props, id).map((setup) => readOf(props, id, setup.id)),
  ]);
  const reads = [props.read, ...each];
  const views = ["codex", ...props.accounts.list.map(({ id }) => id)].map(
    (key) => codexState(props, key).view,
  );
  const times = [...reads, ...views].flatMap((answer) =>
    typeof answer === "string" ? [] : timeOf(answer.checkedAt),
  );
  return times.length === 0 ? undefined : new Date(Math.max(...times));
}
