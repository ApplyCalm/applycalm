import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Agent } from "../../shared/job.ts";
import { usePiModels } from "../settings/providers/pi-models.ts";
import { useOpenCodeModels } from "../settings/providers/opencode-models.ts";
import { isOpenCodeChoice, type OpenCodeModels, type CodexAccount } from "../../shared/settings.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { PickChoice, PickPart } from "./AgentTraits.tsx";
import { pendingPicks, sourceOf } from "./pending-picks.ts";
import { listsModels, modelRows, modelsStatus, onAccount, ready } from "./agent-pick.ts";
import { type FavoriteModel, useFavorites } from "./model-favorites.ts";

export interface Source {
  readonly id: string;
  readonly name: string;
  readonly kind: "model" | "openCode" | "pi";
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

export interface ModelProps {
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  readonly settingsOpen?: boolean;
  readonly piInPicker?: boolean | undefined;
  readonly directInPicker?: boolean | undefined;
  readonly piModel?: string | undefined;
  readonly directModel?: string | undefined;
}

const offersPi = (props: ModelProps) => !!(props.piInPicker || props.agent.pi || props.piModel);
const offersDirect = (props: ModelProps) =>
  !!(props.directInPicker || props.agent.openCode || props.directModel);

function useSources(props: ModelProps): Source[] {
  const { accounts } = props;
  const { t } = useTranslation();
  const sources: Source[] = [
    { id: "codex", name: t("composer.ownCodex"), kind: "model" },
    ...accounts.map(({ id, name }) => ({ id, name, kind: "model" as const })),
  ];
  if (offersDirect(props))
    sources.push({
      id: "openCode",
      name: t("settings.providers.names.opencode"),
      kind: "openCode",
    });
  if (offersPi(props))
    sources.push({ id: "pi", name: t("settings.providers.names.pi"), kind: "pi" });
  return sources;
}

export const accountOf = (source: string) => (source === "codex" ? null : source);

export const favoriteOf = (item: Item): FavoriteModel => ({
  source: item.source.id,
  model: item.value,
});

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

export function changeFor(agent: Agent, item: Item, pending?: Agent): Partial<Agent> | undefined {
  const latest = pending ?? agent;
  if (selected(latest, item)) return undefined;
  if (item.kind === "account" && !latest.pi && !latest.openCode)
    return onAccount(latest, accountOf(item.source.id));
  const model = item.value || null;
  if (item.kind === "pi") return { pi: true, model };
  if (item.kind === "openCode") return { openCode: true, model };
  return { account: accountOf(item.source.id), model: item.kind === "account" ? null : model };
}

/** Until storage answers, a second pick can undo the first even if it still looks checked. */
function usePending(agent: Agent) {
  const [pending] = useState(pendingPicks);
  useEffect(() => pending.shown(agent), [agent, pending]);
  return async (item: Item, pick: PickPart) => {
    const change = changeFor(agent, item, pending.latest());
    return change ? pending.save(change, pick) : true;
  };
}

type Catalogs = Readonly<Record<string, CodexView>>;

/** Read only accounts the person uses, browses or has starred. Retry empty checks on reopening. */
function useCatalogs(
  read: (account: string | null) => Promise<CodexView>,
  sources: readonly Source[],
  open: boolean,
) {
  const [catalogs, setCatalogs] = useState<Catalogs>({});
  const asked = useRef(new Set<string>());
  const ids = sources
    .filter((source) => source.kind === "model")
    .map(({ id }) => id)
    .join("\n");
  useEffect(() => {
    if (!open) {
      for (const [id, view] of Object.entries(catalogs))
        if (!listsModels(view)) asked.current.delete(id);
      return;
    }
    if (!ids) return;
    const readOne = async (id: string) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      if (catalogs[id]) setCatalogs((current) => ({ ...current, [id]: "loading" }));
      const view = await read(accountOf(id));
      setCatalogs((current) => ({ ...current, [id]: view }));
    };
    for (const id of ids.split("\n")) void readOne(id);
  }, [ids, open, read, catalogs]);
  return catalogs;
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
  const { models } = usePiModels(pi, props.piModel, props.settingsOpen);
  const { catalog, direct: last } = useOpenCodeModels(direct ? "direct" : undefined);
  const piStatus = catalogStatus(pi, models);
  const openCodeStatus = catalogStatus(direct, catalog);
  const savedOpenCode =
    openCodeStatus && !last
      ? favorites.flatMap(({ source, model }) =>
          source === "openCode" && isOpenCodeChoice({ source: "direct", model }) ? [model] : [],
        )
      : [];
  return {
    savedOpenCode,
    piStatus,
    openCodeStatus,
    piSignIn: pi && typeof models !== "string" && !models.length,
    signIn: direct && typeof catalog !== "string" && !catalog.length,
    pi: typeof models === "string" ? [] : models,
    openCode: last,
  };
}

type DirectCatalogs = ReturnType<typeof useDirectCatalogs>;

function viewStatus(
  view: string,
  saved: readonly Source[],
  catalogs: DirectCatalogs,
  codex: CodexView | undefined,
) {
  const includes = (id: string) =>
    view === "all" ||
    view === id ||
    (view === "favorites" && saved.some((source) => source.id === id));
  const pi = includes("pi") ? catalogs.piStatus : undefined;
  const openCode = includes("openCode") ? catalogs.openCodeStatus : undefined;
  return {
    codex,
    status: combinedStatus(pi, openCode),
    pi: pi === "failed",
    openCode: openCode === "failed",
    checkingOpenCode: openCode === "loading",
    piSignIn: includes("pi") && catalogs.piSignIn,
    signIn: includes("openCode") && catalogs.signIn,
  };
}

// A hidden provider or a missing connection tells us nothing about its saved models.
function keepFavorites(
  entries: readonly FavoriteModel[],
  groups: readonly ItemGroup[],
  catalogs: DirectCatalogs,
) {
  return entries.filter(({ source, model }) => {
    const group = groups.find(({ id }) => id === source);
    if (group?.items.some(({ value }) => value === model)) return true;
    if (source !== "pi" && source !== "openCode") return false;
    if (!group) return true;
    const models = source === "pi" ? catalogs.pi : catalogs.openCode;
    const [vendor] = model.split("/");
    return !models?.some(({ id }) => id.split("/")[0] === vendor);
  });
}

function starredItems(group: ItemGroup, favorites: ReturnType<typeof useFavorites>) {
  if (group.id !== "openCode") return group.items.filter((item) => favorites.has(favoriteOf(item)));
  // Keep the keyboard on the same favorite when discovery returns a different order.
  const items = new Map(group.items.map((item) => [item.value, item]));
  const order = favorites.entries
    .filter(({ source }) => source === group.id)
    .map(({ model }) => model);
  return [...new Set(order)].flatMap((model) => items.get(model) ?? []);
}

export function useModelBrowser(
  props: ModelProps,
  read: Parameters<typeof useCatalogs>[0],
  open: boolean,
) {
  const sources = useSources(props);
  const current = sourceOf(props.agent);
  const favorites = useFavorites();
  const [tab, browse] = useState<string>();
  const change = usePending(props.agent);
  const active = preferred(sources, current).filter(
    ({ id }) =>
      id === current || id === tab || favorites.entries.some((entry) => entry.source === id),
  );
  const catalogs = useCatalogs(read, active, open);
  const direct = useDirectCatalogs(props, open, favorites.entries);
  const groups = useGroups(props, sources, catalogs, direct);
  const starred = groups.models
    .map((group) => ({
      ...group,
      items: starredItems(group, favorites),
    }))
    .filter((group) => group.items.length > 0);
  const saved = sources.filter(({ id }) => favorites.entries.some((entry) => entry.source === id));
  const initial = favorites.entries.length ? "favorites" : "all";
  const view =
    tab && ["all", "favorites", ...sources.map(({ id }) => id)].includes(tab) ? tab : initial;
  const { searchGroups, shown } = visibleGroups(groups, current, active, view);
  const catalog = catalogs[current] ?? "loading";
  const check = view === "all" ? current : view;
  const visible = view === "favorites" ? saved : sources.filter(({ id }) => id === check);
  const directStatus = viewStatus(view, saved, direct, statusOf(visible, catalogs));
  const searchDirect = viewStatus("all", saved, direct, statusOf(active, catalogs));
  const status = combinedStatus(directStatus.status, directStatus.codex);
  const searchStatus = combinedStatus(searchDirect.status, searchDirect.codex);
  const retained = keepFavorites(favorites.entries, groups.models, direct);
  return {
    catalog,
    piModel: props.agent.pi ? direct.pi.find(({ id }) => id === props.agent.model) : undefined,
    piStatus: direct.piStatus,
    directStatus,
    searchDirect,
    status,
    searchStatus,
    sources,
    searchGroups,
    shown: view === "favorites" ? starred : shown,
    view,
    browse,
    favorites,
    retained,
    change,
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
      .filter(({ id }) => id === current || id === "pi" || id === "openCode")
      .map((group) =>
        group.id === current && current !== "pi" && current !== "openCode"
          ? { ...group, label: groups.label }
          : group,
      ),
  ];
  const searchGroups = [
    groups.accounts,
    ...preferred(groups.models, current, view).filter(
      (group) =>
        active.some(({ id }) => id === group.id) || group.id === "pi" || group.id === "openCode",
    ),
  ];
  return {
    searchGroups,
    shown: view === "all" ? all : groups.models.filter((group) => group.id === view),
  };
}

function statusOf(sources: readonly Source[], catalogs: Catalogs) {
  const readings = sources
    .filter(({ kind }) => kind === "model")
    .map(({ id }) => catalogs[id] ?? "loading");
  return readings.includes("loading")
    ? "loading"
    : readings.find((reading) => modelsStatus(reading) !== undefined);
}

export type ModelBrowser = ReturnType<typeof useModelBrowser>;

function directChoices(source: Source, props: ModelProps, catalogs: DirectCatalogs): PickChoice[] {
  const pi = source.kind === "pi";
  if (pi && catalogs.piStatus === "loading") return [];
  const configured = pi ? props.piModel : props.directModel;
  const current = source.id === sourceOf(props.agent) ? props.agent.model : null;
  const models = pi ? catalogs.pi : catalogs.openCode;
  const names = new Map((models ?? []).map(({ id, name }) => [id, name]));
  const saved = pi ? [] : catalogs.savedOpenCode;
  return [...new Set([configured, current, ...names.keys(), ...saved])].flatMap((value) => {
    if (!value) return [];
    return [
      {
        value,
        label: value,
        fromCodex: true,
        alias: names.get(value),
        unavailable: !pi && (catalogs.openCodeStatus !== undefined || !names.has(value)),
      },
    ];
  });
}

function useGroups(
  props: ModelProps,
  sources: readonly Source[],
  catalogs: Catalogs,
  direct: DirectCatalogs,
) {
  const { t } = useTranslation();
  const choices = (source: Source): PickChoice[] => {
    if (source.kind !== "model") return directChoices(source, props, direct);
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
        ...(item.own ? { note: t("composer.ownModel") } : {}),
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
