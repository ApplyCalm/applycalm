// The list's rows, and the one rule for what a row and its page say while a check runs.
import { PROVIDER_IDS, type ProviderId } from "../../../shared/providers.ts";
import { type AccountColour, colourOf } from "../../../shared/account-look.ts";
import { toolRead } from "./last-answers.ts";
import {
  type CheckPhase,
  codexStatus,
  type CodexView,
  overviewOf,
  providerStatus,
  type ProvidersRead,
} from "./provider-status.ts";
import type { ProviderStatus } from "./provider-words.ts";
import type { ProvidersSectionProps } from "./ProvidersSection.tsx";

/** What the list says about one provider, or about one of the Codex accounts the person added. */
export interface ProviderRow {
  readonly id: ProviderId;
  readonly account?: { readonly id: string; readonly name: string } | undefined;
  /** The colour the person gave this Codex, to tell it from the others. */
  readonly colour?: AccountColour | undefined;
  readonly version: string;
  readonly status: ProviderStatus;
  /** What the last check said, while a new one of this row runs. */
  readonly last?: ProviderStatus | undefined;
}

/** The row's own key: the account's id, or the provider's. */
export const rowKey = (row: ProviderRow) => row.account?.id ?? row.id;

/** What the rows are made of. */
export type Checked = Pick<
  ProvidersSectionProps,
  "read" | "installations" | "last" | "codex" | "accounts" | "notices" | "signingIn" | "signingOut"
>;

function phaseOf(read: ProvidersRead): CheckPhase {
  if (read === "checking") return "checking";
  return read === "failed" ? "failed" : "answered";
}

/** One provider's check: this visit's answer, or the last one until it comes. */
export const readOf = (
  { installations, last, read }: Pick<Checked, "read" | "installations" | "last">,
  id: ProviderId,
) => toolRead(installations?.(id)?.read ?? read, last?.toolOf(id));

/**
 * What the list and the page say of a tool. The last answer stays until the tool's own new one, but
 * for "Not answering", which may be over by now.
 */
export function toolState(props: Checked, id: ProviderId) {
  const read = readOf(props, id);
  const provider = overviewOf(read, id);
  const asking = props.installations?.(id)?.asking ?? props.read === "checking";
  const waits = asking && (props.last === undefined || provider.state === "error");
  const phase = waits ? "checking" : phaseOf(read);
  return {
    read,
    provider,
    phase,
    status: providerStatus(provider, phase),
    last: asking && read !== "checking" ? providerStatus(provider, phaseOf(read)) : undefined,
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

const versionOf = (view: CodexView) => (typeof view === "string" ? undefined : view.version);

/** Each provider's row, with the Codex accounts after Codex's own. */
export function rowsOf(props: Checked): ProviderRow[] {
  const { accounts } = props;
  return PROVIDER_IDS.flatMap((id): ProviderRow[] => {
    if (id !== "codex") {
      const { provider, status, last } = toolState(props, id);
      return [{ id, version: provider.version, status, last }];
    }
    const { version } = overviewOf(readOf(props, id), id);
    const row = (key: string) => {
      const { view, status, last } = codexState(props, key);
      return { id, version: versionOf(view) ?? version, status, last };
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
  const reads = [props.read, ...PROVIDER_IDS.map((id) => readOf(props, id))];
  const views = ["codex", ...props.accounts.list.map(({ id }) => id)].map(
    (key) => codexState(props, key).view,
  );
  const times = [...reads, ...views].flatMap((answer) =>
    typeof answer === "string" ? [] : timeOf(answer.checkedAt),
  );
  return times.length === 0 ? undefined : new Date(Math.max(...times));
}
