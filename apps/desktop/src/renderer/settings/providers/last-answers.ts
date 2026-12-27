// What Settings shows of each provider until its check answers.
import { useState } from "react";
import type { KnownProviders } from "../../../shared/known-providers.ts";
import {
  accountOfKey,
  type ProviderOverview,
  providerOfKey,
  type ToolKey,
} from "../../../shared/providers.ts";
import { type Settings, showsDetails } from "../../../shared/settings.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import { toolSetupOf } from "../../../shared/tool-setup.ts";
import { knownCodex, knownTools, useKnownProviders } from "../../known-providers.ts";
import { type CodexView, isOverviewOf, type ProvidersRead } from "./provider-status.ts";

interface LastTool {
  readonly overview: ProviderOverview;
  readonly checkedAt: string;
}

export interface LastAnswers {
  readonly toolOf: (key: ToolKey) => LastTool | undefined;
  /** The last check of a Codex row: "codex" for the person's own, or an account's id. */
  readonly codexOf: (key: string) => CodexOverview | undefined;
}

/** The last answer about the tool of `key`. One at another path than `saved` is another tool. */
export function lastTool(known: KnownProviders, key: ToolKey, saved: string): LastTool | undefined {
  const last = knownTools(known).find(({ overview }) => isOverviewOf(key)(overview));
  if (last === undefined) return last;
  const path = last.overview.foundIn === "configured" ? last.overview.binaryPath : "";
  return path === saved ? last : undefined;
}

/** One tool's answer, which comes before the answer of the check of them all. */
export const toolRead = (read: ProvidersRead, last: LastTool | undefined): ProvidersRead =>
  read === "failed" || last === undefined
    ? read
    : { providers: [last.overview], checkedAt: last.checkedAt };

export function lastCodex(
  known: KnownProviders,
  account: string | null,
  saved: { readonly path: string; readonly model: string },
): CodexOverview | undefined {
  const last = knownCodex(known, account);
  if (last === undefined || (last.configuredPath ?? "") !== saved.path) return undefined;
  const selectedModel = saved.model || null;
  return { ...last, selectedModel, activeModel: selectedModel ?? last.ownModel };
}

type Details = Readonly<Record<string, CodexOverview["details"]>>;

/**
 * The email and plan each row showed last, which only the page's memory holds. They stay through a
 * new check of an account that shows them, and go with the person's yes.
 */
export function detailsKept(
  last: Details,
  views: Readonly<Record<string, CodexView>>,
  shows: (key: string) => boolean,
): Details {
  const next = Object.fromEntries(
    Object.entries(views).flatMap(([key, view]) => {
      const details = typeof view === "string" ? last[key] : view.details;
      return details === undefined || !shows(key) ? [] : [[key, details] as const];
    }),
  );
  const same =
    Object.keys(next).length === Object.keys(last).length &&
    Object.entries(next).every(([key, details]) => last[key] === details);
  return same ? last : next;
}

/** The path the person set for the tool of `key`. A setup with none runs its provider's tool. */
export const savedPath = (settings: Settings, key: ToolKey): string =>
  toolSetupOf(settings, key).path ?? toolSetupOf(settings, providerOfKey(key) ?? key).path ?? "";

/** `views` are the checks of this visit, by the row's key. */
export function useLastAnswers(
  settings: Settings,
  views: Readonly<Record<string, CodexView>>,
): LastAnswers {
  const known = useKnownProviders();
  const [details, keep] = useState<Details>({});
  const kept = detailsKept(details, views, (key) => showsDetails(settings, accountOfKey(key)));
  if (kept !== details) keep(kept);
  const pathOf = (key: ToolKey) => savedPath(settings, key);
  return {
    toolOf: (key) => lastTool(known, key, pathOf(key)),
    codexOf: (key) => {
      const saved = { path: pathOf(key), model: settings.codexModel ?? "" };
      const last = lastCodex(known, accountOfKey(key), saved);
      const shown = kept[key];
      return last === undefined || shown === undefined ? last : { ...last, details: shown };
    },
  };
}
