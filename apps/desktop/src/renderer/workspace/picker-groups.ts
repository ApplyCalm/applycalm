// The rows of the agent picker, group by group: the Codex accounts, then each provider's models.
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { PickChoice } from "./AgentTraits.tsx";
import { modelRows, ready } from "./agent-pick.ts";
import type { Catalogs } from "./codex-catalogs.ts";
import { sourceOf } from "./pending-picks.ts";
import type { Item, ItemGroup, ModelProps, Source } from "./picker-models.ts";

const accountsOf = (sources: readonly Source[]) => sources.filter(({ kind }) => kind === "model");

/** The Codex account that is the only one, so nothing else needs picking to reach its models. */
export function onlyAccount(sources: readonly Source[]): string | undefined {
  const [first, ...others] = accountsOf(sources);
  return others.length === 0 ? first?.id : undefined;
}

/** The rows of the Codex accounts, once there are two to choose from. */
export const accountRows = (sources: readonly Source[]): Item[] =>
  onlyAccount(sources) === undefined
    ? accountsOf(sources).map((source) => ({
        key: `account:${source.id}`,
        source,
        kind: "account",
        value: source.id,
        label: source.name,
        typed: source.id !== "codex",
      }))
    : [];

interface Account {
  /** The model the agent runs on it, or null for Codex's own. */
  readonly model: string | null;
  readonly source: Source;
}

/**
 * The models of a Codex account. Its own model stands once, noted as the default. Until a list
 * tells it, the account's name leads the rows, as on the button, or the way back to the default.
 */
export function codexRows(
  t: TFunction,
  reading: CodexView,
  { model, source }: Account,
): PickChoice[] {
  const account = { value: "", label: source.name, typed: source.id !== "codex" };
  if (reading === "loading") return model === null ? [account] : [];
  const { named, listed, missing } = modelRows(ready(reading), model);
  const unnamed =
    model === null ? account : { value: "", label: t("settings.providers.modelDefault") };
  const lead =
    named === null
      ? unnamed
      : { value: "", label: t("settings.providers.modelDefaultNamed", { model: named }) };
  return [
    ...(listed.some(({ own }) => own) ? [] : [lead]),
    ...listed.map((item) => ({
      value: item.id,
      label: item.name,
      fromCodex: true,
      ...(item.own ? { own: true, note: t("composer.ownModel") } : {}),
    })),
    ...(missing === null ? [] : [{ value: missing, label: missing, fromCodex: true }]),
  ];
}

/** The rows of `group` in a list that also shows `accounts`, whose names none of them repeats. */
export const besideAccounts = (group: ItemGroup, accounts: readonly Item[]): ItemGroup =>
  accounts.length === 0
    ? group
    : {
        ...group,
        items: group.items.filter(
          ({ kind, value, label, source }) =>
            kind !== "model" || value !== "" || label !== source.name,
        ),
      };

export function useGroups(
  { agent }: ModelProps,
  sources: readonly Source[],
  catalogs: Catalogs,
  providerChoices: (source: Source) => PickChoice[],
) {
  const { t } = useTranslation();
  const choices = (source: Source): PickChoice[] =>
    source.kind === "model"
      ? codexRows(t, catalogs[source.id] ?? "loading", {
          model: source.id === sourceOf(agent) ? agent.model : null,
          source,
        })
      : providerChoices(source);
  const accounts: ItemGroup = {
    id: "accounts",
    label: t("composer.account"),
    items: accountRows(sources),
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
