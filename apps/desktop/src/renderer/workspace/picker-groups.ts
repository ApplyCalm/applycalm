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
  /** Whether no row of the accounts leads to it. */
  readonly only: boolean;
}

/**
 * The models of a Codex account. Its own model stands once, noted as the default. Where no row of
 * the list tells it, a row of Codex's default leads them, unless it would only repeat the account's.
 */
export function codexRows(
  t: TFunction,
  reading: CodexView,
  { model, only }: Account,
): PickChoice[] {
  if (reading === "loading") return [];
  const { named, listed, missing } = modelRows(ready(reading), model);
  const label =
    named === null
      ? t("settings.providers.modelDefault")
      : t("settings.providers.modelDefaultNamed", { model: named });
  return [
    ...(listed.some(({ own }) => own) || (named === null && !only) ? [] : [{ value: "", label }]),
    ...listed.map((item) => ({
      value: item.id,
      label: item.name,
      fromCodex: true,
      ...(item.own ? { own: true, note: t("composer.ownModel") } : {}),
    })),
    ...(missing === null ? [] : [{ value: missing, label: missing, fromCodex: true }]),
  ];
}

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
          only: source.id === onlyAccount(sources),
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
