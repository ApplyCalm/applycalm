import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { sameModel } from "../../shared/fallback.ts";
import type { Agent } from "../../shared/job.ts";
import { type AccountColour } from "../../shared/account-look.ts";
import type { ProviderId } from "../../shared/providers.ts";
import type { MenuProvider } from "../../shared/settings.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { type Coloured, colourIn } from "../colour-in.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import type { PickChoice, PickPart } from "./AgentTraits.tsx";
import { isCodexSource, type Picked, pendingPicks, sourceOf } from "./pending-picks.ts";
import { codexModel, onAccount } from "./agent-pick.ts";
import { cliChoices, cliNotes, type CliPicker, cliStatus, useCliPicker } from "./cli-picker.ts";
import { type AccountStatus, useCatalogs } from "./codex-catalogs.ts";
import {
  directChoices,
  type DirectPicker,
  directStatus as directStatusOf,
  offersDirect,
  offersPi,
  useDirectPicker,
} from "./direct-picker.ts";
import { useInMenu } from "./in-menu.ts";
import { toolInUse } from "./tool-in-use.ts";
import { addedTo, cliOfSource, entrySource, keyOf, onSetup, setupOf } from "./sources.ts";
import { type FavoriteModel, useFavorites } from "./model-favorites.ts";
import { besideAccounts, onlyAccount, useGroups } from "./picker-groups.ts";
import { starredGroups } from "./starred-models.ts";

export interface Source {
  readonly id: string;
  readonly name: string;
  readonly kind: "model" | "openCode" | "pi" | "cli";
  /** The colour the person gave the setup in Settings. */
  readonly colour?: AccountColour | undefined;
}

export interface Item extends PickChoice {
  readonly key: string;
  readonly source: Source;
  readonly kind: Source["kind"] | "account";
}

export interface ItemGroup {
  readonly label: string;
  readonly id: string;
  readonly items: readonly Item[];
}

export interface ModelProps extends Coloured {
  readonly agent: Agent;
  /** For a setting that can name no agent: the button's words then, or null while it names one. */
  readonly none?: string | null;
  /** The button's words while the picked account is removed. Any row is then a new pick. */
  readonly gone?: string | undefined;
  readonly settingsOpen?: boolean;
  readonly piInPicker?: boolean | undefined;
  readonly directInPicker?: boolean | undefined;
  readonly offMenu?: readonly MenuProvider[] | undefined;
  readonly piModel?: string | undefined;
  readonly directModel?: string | undefined;
  readonly cliModel?: string | undefined;
  /** The agent new applications start with, where a pick here changes it. */
  readonly usual?: Agent | undefined;
  /** The setup new applications start on. Omitted, its provider's own. */
  readonly agentSetup?: string | undefined;
}

/** Codex off the menu stays in it while the application or new ones run on it. */
const offersCodex = (props: ModelProps) =>
  !props.offMenu?.includes("codex") ||
  isCodexSource(sourceOf(props.agent)) ||
  !(props.piModel || props.directModel || props.cliModel);

function useSources(props: ModelProps, cli: CliPicker): Source[] {
  const { t } = useTranslation();
  const each = (provider: ProviderId, kind: Source["kind"]): Source[] => [
    {
      id: entrySource(provider),
      name: provider === "codex" ? t("composer.ownCodex") : providerName(t, provider),
      kind,
    },
    ...addedTo(props, provider).map(({ id, name }) => ({ id, name, kind })),
  ];
  const sources = [
    ...(offersCodex(props) ? each("codex", "model") : []),
    ...(offersDirect(props) ? each("opencode", "openCode") : []),
    ...(offersPi(props) ? each("pi", "pi") : []),
    ...cli.providers.flatMap((provider) => each(provider, "cli")),
  ];
  return sources.map((source) => ({ ...source, colour: colourIn(props, keyOf(source.id)) }));
}

/** With no model picked, the one in use is Codex's own: its row in the list, or else the first. */
const namesModel = ({ model }: Pick<Picked, "model">, { value, own }: Item) =>
  model === null ? value === "" || own === true : value === model;

export const selected = (agent: Picked, item: Item) =>
  item.source.id === sourceOf(agent) && (item.kind === "account" || namesModel(agent, item));

export function preferred<T extends { readonly id: string }>(
  items: readonly T[],
  current: string,
  tab?: string,
) {
  const rank = (item: T) => (item.id === tab ? 0 : item.id === current ? 1 : 2);
  return items.toSorted((a, b) => rank(a) - rank(b));
}

/** What a pick of `item` changes. While `unset`, `agent` is only where the picker starts from. */
export function changeFor(
  agent: Agent,
  item: Item,
  pending?: Picked,
  unset = false,
): Partial<Agent> | undefined {
  const latest: Picked = pending ?? agent;
  const account = setupOf(item.source.id);
  // Saved by its name, Codex's own model does not follow Codex yet.
  const named = item.own === true && latest.model === item.value;
  if (selected(latest, item) && !named) {
    if (!unset || pending !== undefined) return undefined;
    // Named whole, as the next click compares with this pick before Settings has it.
    if (item.kind === "account") return { account, model: agent.model };
  }
  if (item.kind === "account" && isCodexSource(sourceOf(latest))) return onAccount(latest, account);
  // The row of Codex's own model follows Codex, also once Codex runs another one by itself.
  const model = item.own ? null : item.value || null;
  const setup = onSetup(item.source.id);
  if (item.kind === "pi") return { pi: true, ...setup, model };
  if (item.kind === "openCode") return { openCode: true, ...setup, model };
  const cli = cliOfSource(item.source.id);
  if (cli) return { cli, ...setup, model };
  // The account alone takes the model Codex had there before another provider was picked.
  return item.kind === "account" ? { account } : { account, model };
}

/** Until storage answers, a second pick can undo the first even if it still looks checked. */
function usePending({ agent, none, gone, usual }: ModelProps) {
  const unset = !!(none ?? gone);
  // The model in use, picked again, becomes the one new applications start with.
  const other = usual !== undefined && !sameModel(usual, agent);
  const [pending] = useState(pendingPicks);
  useEffect(() => pending.shown(agent), [agent, pending]);
  /** Makes the pick, and tells the model the agent then has, or nothing where it was not kept. */
  const change = async (item: Item, pick: PickPart) => {
    const latest = pending.latest() ?? agent;
    const changed = changeFor(agent, item, pending.latest(), unset || other);
    if (changed === undefined) return { model: latest.model };
    return (await pending.save(changed, pick)) ? { model: changed.model } : undefined;
  };
  return { unset, change };
}

export function combinedStatus(
  first: CodexView | undefined,
  second: CodexView | undefined,
): CodexView | undefined {
  return first === "loading" || second === "loading" ? "loading" : (first ?? second);
}

/** Where the setups of `view` stand together: Codex's accounts, Pi's, OpenCode's and one tool's. */
function viewStatus(
  sources: readonly Source[],
  catalogs: DirectPicker,
  { cli, ...account }: AccountStatus & { readonly cli?: ReturnType<typeof cliStatus> },
) {
  const direct = directStatusOf(sources, catalogs);
  const cliFailed = cli !== undefined && cli.state !== "loading" && cli.state !== "models";
  return {
    ...direct,
    codex: account.codex,
    firstRead: account.firstRead,
    checkingCodex: account.checking,
    homeChanged: account.homeChanged,
    accountFolderChanged: account.accountFolderChanged,
    folderUnusable: account.folderUnusable,
    changedAccount: account.changedAccount,
    codexFailed: account.failed,
    codexMissing: account.missing,
    retry:
      account.retry || direct.retry || cliFailed
        ? () => {
            account.retry?.();
            cli?.retry();
            direct.retry?.();
          }
        : undefined,
    status: cli?.state === "loading" ? cli.state : direct.status,
    cli,
  };
}

interface Shown {
  readonly view: string;
  readonly current: string;
  readonly only: string | undefined;
  readonly sources: readonly Source[];
  /** The setups that hold a star. */
  readonly saved: readonly Source[];
  /** The setups whose Codex accounts a search looks through. */
  readonly active: readonly Source[];
}

interface Readings {
  readonly direct: DirectPicker;
  readonly statusOf: ReturnType<typeof useCatalogs>["statusOf"];
  readonly cli: ReturnType<typeof cliStatus>;
}

/** What the setups in view say, and what those a search looks through say. */
function statusesOf(shown: Shown, { direct, statusOf, cli }: Readings) {
  const { view, current, only, sources, saved, active } = shown;
  const check = view === "all" ? current : view;
  const visible = view === "favorites" ? saved : sources.filter(({ id }) => id === check);
  const directStatus = viewStatus(view === "all" ? sources : visible, direct, {
    ...statusOf(visible),
    cli,
  });
  const searchDirect = viewStatus(sources, direct, statusOf(active));
  // The only Codex account pushes the models of the provider in use down once it is read. What
  // else it says waits until the person looks at it.
  const waits =
    view === "all" && statusOf(sources.filter(({ id }) => id === only)).codex === "loading";
  const said = ({ status, codex }: ReturnType<typeof viewStatus>) =>
    waits ? "loading" : combinedStatus(status, codex);
  return {
    directStatus,
    searchDirect,
    status: said(directStatus),
    searchStatus: said(searchDirect),
  };
}

/** The setups in Settings whose provider is off the menu now. */
const hiddenSources = (props: ModelProps, sources: readonly Source[]) =>
  ["codex", ...[...props.accounts, ...(props.setups ?? [])].map(({ id }) => id)].filter(
    (id) => !sources.some((source) => source.id === id),
  );

// A hidden provider or a missing connection tells us nothing about its saved models.
export function keepFavorites(
  entries: readonly FavoriteModel[],
  groups: readonly ItemGroup[],
  catalogs: Pick<DirectPicker, "piOf" | "openCodeOf">,
  hidden: readonly string[],
) {
  return entries.filter(({ source, model }) => {
    const group = groups.find(({ id }) => id === source);
    const item = group?.items.find((entry) => entry.value === model);
    const pi = entrySource(source) === "pi";
    if (item && (!pi || !item.unavailable)) return true;
    // One of a setup the person removed goes, as no list can name it again.
    if (isCodexSource(source) || (!group && setupOf(source) !== null))
      return hidden.includes(source);
    if (!group || cliOfSource(source)) return true;
    const { models } = pi ? catalogs.piOf(source) : catalogs.openCodeOf(source);
    return !models?.some(({ id }) => id.split("/")[0] === model.split("/")[0]);
  });
}

/** The rows of a setup of another provider than Codex, each model under the name the person gave it. */
function toolRows(
  source: Source,
  props: ModelProps,
  { cli, direct }: { readonly cli: CliPicker; readonly direct: DirectPicker },
  favorites: readonly FavoriteModel[],
): PickChoice[] {
  const rows =
    source.kind === "cli"
      ? cliChoices(source.id, props, cli, favorites)
      : directChoices(source, props, direct);
  return rows.map((row) => {
    const label = cli.givenName(keyOf(source.id), row.value);
    return label === undefined ? row : { ...row, label, alias: row.value };
  });
}

export function useModelBrowser(
  props: ModelProps,
  read: Parameters<typeof useCatalogs>[0],
  open: boolean,
  /** Reads the models of every Codex account, for a list that shows them all at once. */
  everyAccount = false,
) {
  const cli = useCliPicker(props, open);
  const sources = useSources(props, cli);
  const current = sourceOf(props.agent);
  const favorites = useFavorites();
  const [tab, browse] = useState<string>();
  const picks = usePending(props);
  const holdsStar = (id: string) => favorites.entries.some((entry) => entry.source === id);
  const inUse = ({ id }: Source) => everyAccount || id === current || id === tab || holdsStar(id);
  const active = preferred(sources, current).filter(inUse);
  // The only Codex account has no row of its own, so its models are the way back to it.
  const only = onlyAccount(sources);
  const initial = favorites.entries.length ? "favorites" : "all";
  const view =
    tab && ["all", "favorites", ...sources.map(({ id }) => id)].includes(tab) ? tab : initial;
  const reads = sources.filter((source) => inUse(source) || (view === "all" && source.id === only));
  const { catalogs, statusOf } = useCatalogs(read, preferred(reads, current), open);
  const direct = useDirectPicker(props, open, favorites.entries);
  const choices = (source: Source) => toolRows(source, props, { cli, direct }, favorites.entries);
  const groups = useInMenu(useGroups(props, sources, catalogs, choices), props, favorites.entries);
  const starred = starredGroups(groups.models, favorites);
  const saved = sources.filter(({ id }) => holdsStar(id));
  const inView = { current, only, reads, view, everyAccount };
  const { searchGroups, shown } = visibleGroups(groups, inView);
  const catalog = catalogs[current] ?? "loading";
  const notes = cliNotes(props.agent, cli);
  const said = statusesOf(
    { view, current, only, sources, saved, active },
    { direct, statusOf, cli: cliStatus(view, cli) },
  );
  const retained = keepFavorites(
    favorites.entries,
    groups.models,
    direct,
    hiddenSources(props, sources),
  );
  return {
    catalog,
    ...notes,
    modelName: notes.modelName ?? codexModel(catalog, props.agent)?.displayName,
    tool: toolInUse(props.agent, cli, direct),
    ...said,
    sources,
    searchGroups,
    shown: view === "favorites" ? starred : shown,
    allUnavailable:
      starred.length > 0 && starred.every((group) => group.items.every((item) => item.unavailable)),
    view,
    browse,
    favorites,
    retained,
    ...picks,
  };
}

interface InView {
  /** Whether the list drops the rows of the accounts, so that each needs one of its own. */
  readonly everyAccount: boolean;
  readonly current: string;
  /** The only Codex account, whose models show beside those of another provider in use. */
  readonly only: string | undefined;
  readonly reads: readonly Source[];
  readonly view: string;
}

function visibleGroups(
  groups: ReturnType<typeof useGroups>,
  { current, only, reads, view, everyAccount }: InView,
) {
  const accounts = everyAccount ? [] : groups.accounts.items;
  const all = [
    groups.accounts,
    ...groups.models
      .filter(({ id }) => id === current || id === only || !isCodexSource(id))
      .map((group) => besideAccounts(group, accounts))
      .map((group) =>
        group.id === current && isCodexSource(current) ? { ...group, label: groups.label } : group,
      ),
  ];
  const searchGroups = [
    groups.accounts,
    ...preferred(groups.models, current, view)
      .filter(
        ({ id }) => id === only || reads.some((source) => source.id === id) || !isCodexSource(id),
      )
      .map((group) => besideAccounts(group, accounts)),
  ];
  return {
    searchGroups,
    shown: view === "all" ? all : groups.models.filter((group) => group.id === view),
  };
}

export type ModelBrowser = ReturnType<typeof useModelBrowser>;
