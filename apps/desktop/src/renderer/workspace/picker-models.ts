import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Agent } from "../../shared/job.ts";
import { usePiModels } from "../settings/providers/pi-models.ts";
import { useWindowReturn } from "../settings/providers/use-installations.ts";
import { useOpenCodeModels } from "../settings/providers/opencode-models.ts";
import { type AccountColour } from "../../shared/account-look.ts";
import {
  isOpenCodeChoice,
  isPiModelId,
  type OpenCodeModels,
  type MenuProvider,
} from "../../shared/settings.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { type Coloured, colourIn } from "../colour-in.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import type { PickChoice, PickPart } from "./AgentTraits.tsx";
import { isCodexSource, pendingPicks, sourceOf } from "./pending-picks.ts";
import { modelRows, onAccount, ready } from "./agent-pick.ts";
import {
  cliChoices,
  cliNotes,
  type CliPicker,
  cliStatus,
  isCliSource,
  useCliPicker,
} from "./cli-picker.ts";
import { accountOf, type AccountStatus, type Catalogs, useCatalogs } from "./codex-catalogs.ts";
import { useInMenu } from "./in-menu.ts";
import { toolInUse } from "./tool-in-use.ts";
import { type FavoriteModel, useFavorites } from "./model-favorites.ts";
import { starredGroups } from "./starred-models.ts";

export interface Source {
  readonly id: string;
  readonly name: string;
  readonly kind: "model" | "openCode" | "pi" | "cli";
  /** The colour the person gave a Codex account in Settings. */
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
}

const offersPi = (props: ModelProps) => !!(props.piInPicker || props.agent.pi || props.piModel);
/** Codex off the menu stays in it while the application or new ones run on it. */
const offersCodex = (props: ModelProps) =>
  !props.offMenu?.includes("codex") ||
  isCodexSource(sourceOf(props.agent)) ||
  !(props.piModel || props.directModel || props.cliModel);
const offersDirect = (props: ModelProps) =>
  !!(props.directInPicker || props.agent.openCode || props.directModel);

function useSources(props: ModelProps, cli: CliPicker): Source[] {
  const { accounts } = props;
  const { t } = useTranslation();
  const codex: Source[] = [
    { id: "codex", name: t("composer.ownCodex"), kind: "model" },
    ...accounts.map(({ id, name }) => ({ id, name, kind: "model" as const })),
  ];
  const sources = offersCodex(props) ? codex : [];
  if (offersDirect(props))
    sources.push({
      id: "openCode",
      name: t("settings.providers.names.opencode"),
      kind: "openCode",
    });
  if (offersPi(props))
    sources.push({ id: "pi", name: t("settings.providers.names.pi"), kind: "pi" });
  for (const id of cli.providers) sources.push({ id, name: providerName(t, id), kind: "cli" });
  return sources.map((source) => ({ ...source, colour: colourIn(props, source.id) }));
}

export const selected = (agent: Agent, item: Item) =>
  item.source.id === sourceOf(agent) &&
  (item.kind === "account" || item.value === (agent.model ?? ""));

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
  pending?: Agent,
  unset = false,
): Partial<Agent> | undefined {
  const latest = pending ?? agent;
  const account = accountOf(item.source.id);
  if (selected(latest, item)) {
    if (!unset || pending !== undefined) return undefined;
    // Named whole, as the next click compares with this pick before Settings has it.
    if (item.kind === "account") return { account, model: latest.model };
  }
  if (item.kind === "account" && isCodexSource(sourceOf(latest))) return onAccount(latest, account);
  const model = item.value || null;
  if (item.kind === "pi") return { pi: true, model };
  if (item.kind === "openCode") return { openCode: true, model };
  if (isCliSource(item.source)) return { cli: item.source.id, model };
  return { account, model: item.kind === "account" ? null : model };
}

/** Until storage answers, a second pick can undo the first even if it still looks checked. */
function usePending({ agent, none, gone }: ModelProps) {
  const unset = !!(none ?? gone);
  const [pending] = useState(pendingPicks);
  useEffect(() => pending.shown(agent), [agent, pending]);
  const change = async (item: Item, pick: PickPart) => {
    const changed = changeFor(agent, item, pending.latest(), unset);
    return changed ? pending.save(changed, pick) : true;
  };
  return { unset, change };
}

export function combinedStatus(
  first: CodexView | undefined,
  second: CodexView | undefined,
): CodexView | undefined {
  return first === "loading" || second === "loading" ? "loading" : (first ?? second);
}

function catalogStatus(enabled: boolean, result: OpenCodeModels | "checking" | "failed") {
  if (!enabled || typeof result !== "string") return undefined;
  return result === "checking" ? ("loading" as const) : ("failed" as const);
}

function useDirectCatalogs(props: ModelProps, open: boolean, favorites: readonly FavoriteModel[]) {
  const pi = open && offersPi(props);
  const direct = open && offersDirect(props);
  const visit = useWindowReturn(offersPi(props) && !props.settingsOpen);
  const {
    models,
    previous,
    retry: retryPi,
  } = usePiModels(pi, props.piModel, props.settingsOpen, visit);
  const {
    catalog,
    direct: last,
    retry: retryOpenCode,
  } = useOpenCodeModels(direct ? "direct" : undefined);
  const piStatus = catalogStatus(pi, models);
  const openCodeStatus = catalogStatus(direct, catalog);
  const savedOpenCode =
    openCodeStatus && !last
      ? favorites.flatMap(({ source, model }) =>
          source === "openCode" && isOpenCodeChoice({ source: "direct", model }) ? [model] : [],
        )
      : [];
  return {
    retryPi,
    retryOpenCode,
    savedPi: pi
      ? favorites.flatMap(({ source, model }) =>
          source === "pi" && isPiModelId(model) ? [model] : [],
        )
      : [],
    savedOpenCode,
    piStatus,
    openCodeStatus,
    piSignIn: pi && typeof models !== "string" && !models.length,
    signIn: direct && typeof catalog !== "string" && !catalog.length,
    pi: models === "checking" && previous ? previous : typeof models === "string" ? [] : models,
    openCode: last,
  };
}

type DirectCatalogs = ReturnType<typeof useDirectCatalogs>;

function viewStatus(
  view: string,
  saved: readonly Source[],
  catalogs: DirectCatalogs,
  { cli, ...account }: AccountStatus & { readonly cli?: ReturnType<typeof cliStatus> },
) {
  const includes = (id: string) =>
    view === "all" ||
    view === id ||
    (view === "favorites" && saved.some((source) => source.id === id));
  const pi = includes("pi") ? catalogs.piStatus : undefined;
  const openCode = includes("openCode") ? catalogs.openCodeStatus : undefined;
  const cliFailed = cli !== undefined && cli.state !== "loading" && cli.state !== "models";
  return {
    codex: account.codex,
    firstRead: account.firstRead,
    checkingCodex: account.checking,
    homeChanged: account.homeChanged,
    accountFolderChanged: account.accountFolderChanged,
    folderUnusable: account.folderUnusable,
    codexFailed: account.failed,
    retry:
      account.retry || pi === "failed" || openCode === "failed" || cliFailed
        ? () => {
            account.retry?.();
            cli?.retry();
            if (pi === "failed") catalogs.retryPi();
            if (openCode === "failed") catalogs.retryOpenCode();
          }
        : undefined,
    status: cli?.state === "loading" ? cli.state : combinedStatus(pi, openCode),
    cli,
    pi: pi === "failed",
    openCode: openCode === "failed",
    checkingOpenCode: openCode === "loading",
    piSignIn: includes("pi") && catalogs.piSignIn,
    signIn: includes("openCode") && catalogs.signIn,
  };
}

const hiddenCodex = (props: ModelProps) =>
  offersCodex(props) ? [] : ["codex", ...props.accounts.map(({ id }) => id)];

// A hidden provider or a missing connection tells us nothing about its saved models.
export function keepFavorites(
  entries: readonly FavoriteModel[],
  groups: readonly ItemGroup[],
  catalogs: Pick<DirectCatalogs, "pi" | "openCode">,
  /** The Codex accounts while Codex is off the menu, and none while it is on it. */
  hidden: readonly string[],
) {
  return entries.filter(({ source, model }) => {
    const group = groups.find(({ id }) => id === source);
    const item = group?.items.find((entry) => entry.value === model);
    if (item && (source !== "pi" || !item.unavailable)) return true;
    if (isCodexSource(source)) return hidden.includes(source);
    if (!group) return true;
    const models = source === "pi" ? catalogs.pi : catalogs.openCode;
    return !models?.some(({ id }) => id.split("/")[0] === model.split("/")[0]);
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
  const active = preferred(sources, current).filter(
    ({ id }) => everyAccount || id === current || id === tab || holdsStar(id),
  );
  const { catalogs, statusOf } = useCatalogs(read, active, open);
  const direct = useDirectCatalogs(props, open, favorites.entries);
  const choices = (source: Source) =>
    isCliSource(source)
      ? cliChoices(source, props, cli, favorites.entries)
      : directChoices(source, props, direct);
  const groups = useInMenu(useGroups(props, sources, catalogs, choices), props, favorites.entries);
  const starred = starredGroups(groups.models, favorites);
  const saved = sources.filter(({ id }) => holdsStar(id));
  const initial = favorites.entries.length ? "favorites" : "all";
  const view =
    tab && ["all", "favorites", ...sources.map(({ id }) => id)].includes(tab) ? tab : initial;
  const { searchGroups, shown } = visibleGroups(groups, current, active, view);
  const catalog = catalogs[current] ?? "loading";
  const check = view === "all" ? current : view;
  const visible = view === "favorites" ? saved : sources.filter(({ id }) => id === check);
  const directStatus = viewStatus(view, saved, direct, {
    ...statusOf(visible),
    cli: cliStatus(view, cli),
  });
  const searchDirect = viewStatus("all", saved, direct, statusOf(active));
  const status = combinedStatus(directStatus.status, directStatus.codex);
  const searchStatus = combinedStatus(searchDirect.status, searchDirect.codex);
  const retained = keepFavorites(favorites.entries, groups.models, direct, hiddenCodex(props));
  return {
    catalog,
    ...cliNotes(props.agent, cli),
    tool: toolInUse(props.agent, cli, direct),
    directStatus,
    searchDirect,
    status,
    searchStatus,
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

function visibleGroups(
  groups: ReturnType<typeof useGroups>,
  current: string,
  active: readonly Source[],
  view: string,
) {
  const all = [
    groups.accounts,
    ...groups.models
      .filter(({ id }) => id === current || !isCodexSource(id))
      .map((group) =>
        group.id === current && isCodexSource(current) ? { ...group, label: groups.label } : group,
      ),
  ];
  const searchGroups = [
    groups.accounts,
    ...preferred(groups.models, current, view).filter(
      (group) => active.some(({ id }) => id === group.id) || !isCodexSource(group.id),
    ),
  ];
  return {
    searchGroups,
    shown: view === "all" ? all : groups.models.filter((group) => group.id === view),
  };
}

export type ModelBrowser = ReturnType<typeof useModelBrowser>;

function directChoices(source: Source, props: ModelProps, catalogs: DirectCatalogs): PickChoice[] {
  const pi = source.kind === "pi";
  const checking = pi && catalogs.piStatus === "loading";
  const configured = pi ? props.piModel : props.directModel;
  const current = source.id === sourceOf(props.agent) ? props.agent.model : null;
  const models = pi ? catalogs.pi : catalogs.openCode;
  const names = new Map((models ?? []).map(({ id, name }) => [id, name]));
  const saved = pi ? catalogs.savedPi : catalogs.savedOpenCode;
  const defaults = checking ? [] : [configured, current];
  return [...new Set([...defaults, ...names.keys(), ...saved])].flatMap((value) => {
    if (!value) return [];
    return [
      {
        value,
        label: value,
        fromCodex: true,
        alias: names.get(value),
        unavailable: pi
          ? checking || (value !== configured && value !== current && !names.has(value))
          : catalogs.openCodeStatus !== undefined || !names.has(value),
      },
    ];
  });
}

function useGroups(
  props: ModelProps,
  sources: readonly Source[],
  catalogs: Catalogs,
  providerChoices: (source: Source) => PickChoice[],
) {
  const { t } = useTranslation();
  const choices = (source: Source): PickChoice[] => {
    if (source.kind !== "model") return providerChoices(source);
    const reading = catalogs[source.id] ?? "loading";
    if (reading === "loading") return [];
    const overview = ready(reading);
    const model = source.id === sourceOf(props.agent) ? props.agent.model : null;
    const { named, listed, missing } = modelRows(overview, model);
    return [
      {
        value: "",
        label:
          named === null
            ? t("settings.providers.modelDefault")
            : t("settings.providers.modelDefaultNamed", { model: named }),
      },
      ...listed.map((item) => ({
        value: item.id,
        label: item.name,
        fromCodex: true,
        ...(item.own ? { own: true, note: t("composer.ownModel") } : {}),
      })),
      ...(missing === null ? [] : [{ value: missing, label: missing, fromCodex: true }]),
    ];
  };
  const accounts: ItemGroup = {
    id: "accounts",
    label: t("composer.account"),
    items: sources
      .filter((source) => source.kind === "model")
      .map((source) => ({
        key: `account:${source.id}`,
        source,
        kind: "account",
        value: source.id,
        label: source.name,
        typed: source.id !== "codex",
      })),
  };
  const models = sources.map((source): ItemGroup => ({
    id: source.id,
    label: source.name,
    items: choices(source).map((choice) => ({
      ...choice,
      key: `${source.id}:${choice.value}`,
      source,
      kind: source.kind,
    })),
  }));
  return { accounts, models, label: t("composer.model") };
}
