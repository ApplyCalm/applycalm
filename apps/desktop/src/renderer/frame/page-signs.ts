// What the sidebar's rows of pages say beside their names, as the owner asked on 2026-12-27: how
// many applications need the person, where the agent works, that a CV import waits, and that the AI
// for new applications can't run. Each comes from what the app knows, so no tool starts for a sign.
import type { NavigationItem, NavigationSign } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { defaultAgent } from "../../shared/fallback.ts";
import type { ImportStatus } from "../../shared/import-state.ts";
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
import { atWorkNow } from "../applications/live-record.ts";
import { count, type Locale } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { knownCli, knownRefusal, useKnownProviders } from "../known-providers.ts";
import { lastCodex, lastTool, savedPath } from "../settings/providers/last-answers.ts";
import { codexStatus } from "../settings/providers/provider-status.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { useFrameData } from "./frame-data.ts";
import { waitingRoute } from "../turn/turn-route.ts";
import { lookSign } from "./look-sign.ts";
import { otherSign } from "../other/other-sign.ts";
import { useSeen } from "./visits.ts";
import { type WaitingJob, waitingNow } from "./waiting-now.ts";

/** The applications that wait on the person, and which of them they only have to submit. */
export interface Waits {
  readonly asks: number;
  readonly ready: number;
}

/** Whether only Submit is left, also by the status the person set themselves. */
const onlySubmits = ({ waiting, status }: Pick<WaitingJob, "waiting" | "status">): boolean =>
  waiting === "ready" || (waiting === "savedStatus" && status === "ready");

/** How many of those that wait only have to be submitted, and how many ask for something else. */
export function needYou(waiting: readonly Pick<WaitingJob, "waiting" | "status">[]): Waits {
  const ready = waiting.filter(onlySubmits).length;
  return { asks: waiting.length - ready, ready };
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
  const { pi, openCode, model } = defaultAgent(settings);
  // Pi and OpenCode take a key for each company whose models they run.
  const vendor = pi || openCode ? model?.split("/")[0] : undefined;
  const why = knownRefusal(known, key, vendor) ?? toldBy(settings, known, key);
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

/** What waits on the person in words, such as "2 applications need you, 1 application ready to submit". */
function waitWords(t: TFunction, { asks, ready }: Waits, locale: Locale): string | undefined {
  const asking = t("frame.signs.needYou", { count: asks, applications: count(asks, locale) });
  if (ready === 0) return asks === 0 ? undefined : asking;
  const submits = t("frame.signs.ready", { count: ready, applications: count(ready, locale) });
  return asks === 0 ? submits : t("frame.signs.both", { asking, submits });
}

/** What the CVs' row says of a CV import: that the AI reads, or that it waits on the person. */
export function importSign(
  t: TFunction,
  status: ImportStatus | undefined,
  locale: Locale,
): NavigationSign | undefined {
  if (!status) return undefined;
  if (status === "reading") return { kind: "works", words: t("frame.signs.importReads") };
  if (status === "building") return { kind: "works", words: t("cvBuild.signBuilding") };
  if (status === "asking") return { kind: "works", words: t("cvBuild.signAsking") };
  const words = status === "build" ? t("cvBuild.signBuild") : t("frame.signs.importWaits");
  return { kind: "count", count: count(1, locale), words };
}

/** Both of two things that wait on the person, in words, or the one there is. */
const bothWords = (t: TFunction, asking: string | undefined, submits: string | undefined) =>
  asking && submits ? t("frame.signs.both", { asking, submits }) : (asking ?? submits);

interface Signed {
  /** The pages, with the sign of each that has something to say. */
  readonly pages: readonly NavigationItem[];
  /** What waits on the person, for the button that shows the sidebar while it is hidden. */
  readonly waits: string | undefined;
}

type Signs = Readonly<Record<string, { readonly sign?: NavigationSign; readonly href?: string }>>;

interface Known {
  readonly cv: NavigationSign | undefined;
  /** What the other computer says of its applications. */
  readonly other?: NavigationSign | undefined;
  /** What the applications give, or undefined until they are read. */
  readonly jobs: { readonly signs: Signs; readonly words: string | undefined } | undefined;
}

/** `pages` with their signs. That of a CV import waits for no application to be read. */
export function withSigns<Page extends object & { readonly id: string }>(
  t: TFunction,
  pages: readonly Page[],
  { cv, other, jobs }: Known,
) {
  const signs: Signs = {
    ...jobs?.signs,
    ...(cv && { cv: { sign: cv } }),
    ...(other && { other: { sign: other } }),
  };
  const waits = [cv, other].map((sign) => (sign?.kind === "count" ? sign.words : undefined));
  return {
    pages: pages.map((page) => ({ ...page, ...signs[page.id] })),
    waits: waits.reduce((before, words) => bothWords(t, before, words), jobs?.words),
  };
}

/**
 * The signs of `pages`. A preview page, which reads no workspace, shows none. While the agent works, Workspace opens the application it works on, and Find jobs the
 * list that is being read or that the person has not seen.
 */
export function useSignedPages(pages: readonly NavigationItem[], settings: Settings): Signed {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base, cvImport, line, now, other, threads, workingOn, searches = [] } = useFrameData();
  const seen = useSeen();
  const known = useKnownProviders();
  const told = { cv: importSign(t, cvImport, locale), other: otherSign(t, other, locale) };
  if (threads === undefined) return withSigns(t, pages, { ...told, jobs: undefined });
  const waits = waitingNow({ workingOn, line, threads, now });
  const waiting = needYou(waits);
  const toWaits = waitingRoute(waits);
  const words = waitWords(t, waiting, locale);
  const trouble = agentTrouble(settings, known);
  const at = atWorkNow(line, workingOn);
  const total = count(waiting.asks + waiting.ready, locale);
  const works = { kind: "works", words: t("frame.signs.agentWorks") } as const;
  const look = lookSign(t, locale, searches, seen);
  const list = look?.search === undefined ? {} : { href: `${base}find/${look.search}` };
  const signs: Signs = {
    ...(words === undefined
      ? {}
      : {
          applications: {
            sign: {
              kind: "count",
              count: total,
              words,
              ...(toWaits === undefined ? {} : { href: `${base}${toWaits}` }),
            },
          },
        }),
    ...(look && { find: { sign: look.sign, ...list } }),
    ...(at === undefined ? {} : { workspace: { sign: works, href: `${base}workspace/${at}` } }),
    ...(trouble && { settings: { sign: { kind: "warning", words: troubleWords(t, trouble) } } }),
  };
  return withSigns(t, pages, { ...told, jobs: { signs, words } });
}
