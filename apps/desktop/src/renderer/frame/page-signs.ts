// What the sidebar's rows of pages say beside their names, as the owner asked on 2026-12-27: how
// many applications need the person, that the agent works, and that the AI for new applications
// can't run. Each comes from what the app knows already, so no tool starts for a sign.
import type { NavigationItem, NavigationSign } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { defaultAgent } from "../../shared/fallback.ts";
import { type KnownProviders, type Trouble, troubleOf } from "../../shared/known-providers.ts";
import {
  accountOfKey,
  type ProviderId,
  providerOf,
  providerOfKey,
  type ToolKey,
} from "../../shared/providers.ts";
import type { Settings } from "../../shared/settings.ts";
import { settingsSetup, setupNamed } from "../../shared/setups.ts";
import type { WaitingLine } from "../../shared/waiting-line.ts";
import { count, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { knownCli, knownRefusal, useKnownProviders } from "../known-providers.ts";
import type { Listed } from "../preview/model.ts";
import { lastCodex, lastTool, savedPath } from "../settings/providers/last-answers.ts";
import { codexStatus } from "../settings/providers/provider-status.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { useFrameData } from "./frame-data.ts";

interface Row {
  readonly snoozed: boolean;
  /** What the person has to do there, or null when nothing waits on them. */
  readonly step: unknown;
}

/** How many of the rows wait on the person. One put aside until later does not count. */
export const needYou = (rows: readonly Row[]): number =>
  rows.filter(({ step, snoozed }) => step !== null && !snoozed).length;

/** Whether the agent works now. One that asked something first stands still until the answer. */
export function agentWorks(
  line: Pick<WaitingLine, "running"> | undefined,
  workingOn: readonly Pick<Listed, "id" | "agentAsks">[],
): boolean {
  if (line === undefined || line.running === null) return false;
  return workingOn.find(({ id }) => id === line.running)?.agentAsks !== true;
}

/** Why the setup of `key` can't run, as the last check of it told. Codex's own finds its tool too. */
function toldBy(settings: Settings, known: KnownProviders, key: ToolKey): Trouble | undefined {
  const path = savedPath(settings, key);
  if (providerOfKey(key) === "codex") {
    const codex = lastCodex(known, accountOfKey(key), { path, model: "" });
    return troubleOf(codex && codexStatus(codex));
  }
  const tool = troubleOf(lastTool(known, key, path)?.overview.state);
  return tool ?? troubleOf(knownCli(known, key)?.state);
}

interface AgentTrouble {
  readonly provider: ProviderId;
  /** The name of the setup the person added, or undefined for the provider's own. */
  readonly name: string | undefined;
  readonly why: Trouble;
}

/** Why the AI new applications start with can't run, as the last checks and runs told it. */
export function agentTrouble(settings: Settings, known: KnownProviders): AgentTrouble | undefined {
  const provider = providerOf(defaultAgent(settings));
  const key = settingsSetup(settings, provider) ?? provider;
  const why = knownRefusal(known, key) ?? toldBy(settings, known, key);
  return why && { provider, name: setupNamed(settings, key)?.name, why };
}

function troubleWords(t: TFunction, { provider, name: setup, why }: AgentTrouble): string {
  const own = providerName(t, provider);
  const name =
    setup === undefined
      ? own
      : t("settings.providers.accountTitle", { provider: own, name: setup });
  return why === "missing"
    ? t("frame.signs.missing", { name })
    : t("frame.signs.signedOut", { name });
}

const countSign = (t: TFunction, waiting: number, locale: Locale): NavigationSign => {
  const applications = count(waiting, locale);
  const words = t("frame.signs.needYou", { count: waiting, applications });
  return { kind: "count", count: applications, words };
};

/**
 * `pages` with the sign of each that has something to say, where `rows` are Working on's. A preview
 * page, which has no line, shows none.
 */
export function useSignedPages(
  pages: readonly NavigationItem[],
  rows: readonly Row[],
  settings: Settings,
): readonly NavigationItem[] {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line, workingOn } = useFrameData();
  const known = useKnownProviders();
  if (line === undefined) return pages;
  const waiting = needYou(rows);
  const trouble = agentTrouble(settings, known);
  const signs: Readonly<Record<string, NavigationSign | undefined>> = {
    applications: waiting === 0 ? undefined : countSign(t, waiting, locale),
    workspace: agentWorks(line, workingOn)
      ? { kind: "works", words: t("frame.signs.agentWorks") }
      : undefined,
    settings: trouble && { kind: "warning", words: troubleWords(t, trouble) },
  };
  return pages.map((page) => {
    const sign = signs[page.id];
    return sign === undefined ? page : { ...page, sign };
  });
}
