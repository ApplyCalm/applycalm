import type { TFunction } from "i18next";
import {
  Ban,
  Check,
  CircleAlert,
  CirclePause,
  CircleStop,
  Globe,
  Hand,
  Play,
  RotateCcw,
  Send,
} from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import type { FeedItem } from "../preview/model.ts";
import type { RunEnd } from "../preview/run-end.ts";
import { Button, Icon } from "@applycalm/ui";
import { CARD, HEADING } from "./Cards.tsx";
import { cliWords, providerName } from "../settings/providers/provider-words.ts";
import { CodexSignInLink, ToolSignIn } from "../settings/providers/ToolSignIn.tsx";
import { ProviderPlaces } from "./ProviderPlaces.tsx";
import { RunFixes } from "./RunFixes.tsx";
import { EndLine, Said, SearchedWith, StoppedAt } from "./EndLine.tsx";
import { LimitEnded } from "./LimitEnded.tsx";
import { CONTINUES } from "./live-end.ts";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

// A pending proposal returns after the person corrects the CV. Only a failed start needs a retry, and
// one with no CV has none to try with before there is one (cvHere).
const NO_RETRY: readonly RunEnd[] = [
  "noCv",
  "tookControl",
  "notPublicQuestion",
  "notPublicSaved",
  "excludedCvCard",
  "savedCvGone",
  "wentOn",
];

// Their words name a page of the app whatever Try again could start, so its button always shows.
const NAMES_A_PAGE: readonly RunEnd[] = ["noCv", "excludedCv", "excludedCvCard", "savedCvGone"];

// The agent picked now can't search for a job, which needs another agent or a link.
const NEEDS_LINK: readonly RunEnd[] = ["cliLink", "piLink"];

// A run that went on needs nothing of the person, so its mark is quiet as well.
const QUIET: readonly RunEnd[] = [...CONTINUES, "wentOn"];

// The person's own Stop, Take control, Send it or work on another application is no fault.
const BY_PERSON: readonly RunEnd[] = [
  "byPerson",
  "forced",
  "tookControl",
  "sentForm",
  "otherApplication",
];

/**
 * The run ended before its work was done: why, what to do, and Try again, as the owner chose on
 * 2026-12-02. Codex's reasons take CV import's approved words. An error Codex ended on shows what
 * Codex said, as T3 Code shows a provider's failure: as text, never as a link. Where Try again
 * would start no turn, the ready card has the button that fills the form again, or Hand back is not
 * offered after Take control, the end says only why. An
 * agent that can't do this job still offers the agent menu, as another agent brings Try again back.
 */
export function RunEnded({ item }: { readonly item: Item<"ended"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const words = useEndWords(item);
  const why = useWhyWords(words, item.cli);
  const retryOff = actions?.retryOff === true;
  const onCard = item.onCard === true;
  const whyOnly =
    retryOff || onCard || (item.reason === "tookControl" && actions?.handBackOff === true);
  const canRetry = !(retryOff || onCard || item.retryOff || NO_RETRY.includes(item.reason));
  const otherAgent =
    (actions?.agentWanted === true && NEEDS_LINK.includes(item.reason)) ||
    (item.retryOff === true && !retryOff);
  // The person's own end takes a quiet mark, and so does the app's closing.
  const quiet = BY_PERSON.includes(item.reason) || QUIET.includes(item.reason);
  const fixes = canRetry || onCard || otherAgent || NAMES_A_PAGE.includes(item.reason);
  const mark = markOf(item.reason);
  // A newer build may have ended any agent's run, not only Codex's.
  const saidBy = item.reason === "laterBuild" ? t("run.ended.agentSaid") : t("run.ended.codexSaid");
  if (item.limit)
    return <LimitEnded item={item} limit={item.limit} off={!canRetry} otherAgent={otherAgent} />;
  return (
    <div className="flex flex-col items-start gap-3">
      <EndLine
        at={item.at}
        icon={mark}
        pointing={mark === Send}
        quiet={quiet}
        good={item.reason === "cvHere"}
        words={(whyOnly ? why : words)[item.reason]}
      />
      {item.said === undefined ? null : <Said by={saidBy} said={item.said} />}
      {item.step === undefined ? null : <StoppedAt step={item.step} />}
      {canRetry ? <SignInHere item={item} /> : null}
      <div className={item.reason === "noCv" ? "flex flex-wrap items-center gap-2" : "contents"}>
        {fixes ? <RunFixes reason={item.reason} cli={item.cli} account={item.account} /> : null}
        {canRetry ? <Retry goesOn={CONTINUES.includes(item.reason)} /> : null}
      </div>
    </div>
  );
}

/** The sign-in an end asks for, before its Try again. */
function SignInHere({ item: { reason, cli, account } }: { readonly item: Item<"ended"> }) {
  if (reason === "cliSignedOut" && cli) return <ToolSignIn provider={cli} account={account} told />;
  if (reason !== "signedOut") return null;
  return <CodexSignInLink account={account} />;
}

/** The mark of an end: the person's Take control, Send it or Stop, or a fault. */
const markOf = (reason: RunEnd) => {
  if (reason === "tookControl") return Hand;
  if (reason === "sentForm") return Send;
  if (reason === "cvHere") return Check;
  if (QUIET.includes(reason)) return CirclePause;
  return BY_PERSON.includes(reason) ? CircleStop : CircleAlert;
};

/** The CV the person has since, by name when it is their only one. */
const savedWords = (t: TFunction, name: string | undefined): string =>
  name === undefined ? t("run.ended.cvsHere") : t("run.ended.cvHere", { name: isolated(name) });

/** Each reason's words by its whole key, so every message is found where it is used. */
function useEndWords({ cli, limit, savedCv }: Item<"ended">): Record<RunEnd, string> {
  const { t } = useTranslation();
  const tool = cliWords(t, cli ?? "claude");
  return {
    cliFailed: t("run.ended.cliFailed", tool),
    cliMissing: t("run.ended.cliMissing", tool),
    cliSignedOut: t("run.ended.cliSignedOut", tool),
    cliLink: t("settings.providers.cli.link", tool),
    cliStopped: t("run.ended.cliStopped", tool),
    piPictures: t("run.ended.piPictures"),
    sentForm: t("run.ended.sentForm"),
    usageLimit: t("run.ended.usageLimit", { name: providerName(t, limit?.ran ?? "codex") }),
    piEffort: t("run.ended.effort", { name: providerName(t, "pi") }),
    openCodeEffort: t("run.ended.effort", { name: providerName(t, "opencode") }),
    cliEffort: t("run.ended.effort", tool),
    piFailed: t("run.ended.piFailed"),
    piLink: t("settings.providers.pi.link"),
    piStopped: t("run.ended.piStopped"),
    searchEnded: t("run.ended.searchEnded"),
    tinyfishKey: t("run.ended.tinyfishKey"),
    openCodeSearch: t("run.ended.openCodeSearch"),
    providerChanged: t("run.ended.providerChanged"),
    openCodeCleanup: t("errors.openCodeCleanup"),
    openCodeFailed: t("run.ended.openCodeFailed"),
    codexMissing: t("run.ended.codexMissing"),
    codexVersion: t("run.ended.codexVersion"),
    signedOut: t("run.ended.signedOut"),
    signInLocked: t("run.ended.signInLocked"),
    serverName: t("run.ended.serverName"),
    homeChanged: t("run.ended.homeChanged"),
    folderUnusable: t("run.ended.folderUnusable"),
    accountFolderChanged: t("run.ended.accountFolderChanged"),
    accountRemoved: t("run.ended.accountRemoved"),
    modelNotListed: t("run.ended.modelNotListed"),
    picturesUnsupported: t("run.ended.picturesUnsupported"),
    stopped: t("run.ended.stopped"),
    cutOff: t("run.ended.cutOff"),
    wentOn: t("run.ended.wentOn"),
    notStarted: t("run.ended.notStarted"),
    askedNothing: t("run.ended.askedNothing"),
    codexError: t("run.ended.codexError"),
    byPerson: t("run.ended.byPerson"),
    forced: t("run.ended.forced"),
    noCv: t("run.ended.noCv"),
    cvHere: savedWords(t, savedCv),
    excludedCv: t("run.ended.excludedCv"),
    excludedCvCard: t("run.ended.excludedCv"),
    savedCvGone: t("run.ended.savedCvGone"),
    excludedCvLeftWork: t("run.endedWhy.excludedCv"),
    tookControl: t("run.ended.tookControl"),
    otherApplication: t("run.ended.otherApplication"),
    notPublic: t("run.ended.notPublic"),
    notPublicQuestion: t("run.ended.notPublicQuestion"),
    notPublicSaved: t("run.ended.notPublicSaved"),
    tabCrashed: t("run.ended.tabCrashed"),
    noPage: t("run.ended.noPage"),
    noResults: t("run.ended.noResults"),
    laterBuild: t("run.ended.laterBuild"),
  };
}

/**
 * Each reason's words without a step the person can't take: pressing Try again where it starts no
 * turn, or Hand back where it is not offered.
 */
function useWhyWords(
  words: Record<RunEnd, string>,
  cli: Item<"ended">["cli"],
): Record<RunEnd, string> {
  const { t } = useTranslation();
  const tool = cliWords(t, cli ?? "claude");
  return {
    ...words,
    cliFailed: t("run.endedWhy.cliFailed", tool),
    cliMissing: t("run.endedWhy.cliMissing", tool),
    cliSignedOut: t("run.endedWhy.cliSignedOut", tool),
    cliStopped: t("run.endedWhy.cliStopped", tool),
    sentForm: t("run.endedWhy.sentForm"),
    tookControl: t("run.endedWhy.tookControl"),
    piPictures: t("run.endedWhy.piPictures"),
    piFailed: t("run.endedWhy.piFailed"),
    openCodeFailed: t("run.endedWhy.openCodeFailed"),
    openCodeSearch: t("run.endedWhy.openCodeSearch"),
    tinyfishKey: t("run.endedWhy.tinyfishKey"),
    codexMissing: t("run.endedWhy.codexMissing"),
    codexVersion: t("run.endedWhy.codexVersion"),
    signedOut: t("run.endedWhy.signedOut"),
    signInLocked: t("run.endedWhy.signInLocked"),
    serverName: t("run.endedWhy.serverName"),
    homeChanged: t("run.endedWhy.homeChanged"),
    folderUnusable: t("run.endedWhy.folderUnusable"),
    accountFolderChanged: t("run.endedWhy.accountFolderChanged"),
    accountRemoved: t("run.endedWhy.accountRemoved"),
    modelNotListed: t("run.endedWhy.modelNotListed"),
    piEffort: t("run.endedWhy.effort", { name: providerName(t, "pi") }),
    openCodeEffort: t("run.endedWhy.effort", { name: providerName(t, "opencode") }),
    cliEffort: t("run.endedWhy.effort", tool),
    piStopped: t("run.endedWhy.piStopped"),
    picturesUnsupported: t("run.endedWhy.picturesUnsupported"),
    stopped: t("run.endedWhy.stopped"),
    cutOff: t("run.endedWhy.cutOff"),
    notStarted: t("run.endedWhy.notStarted"),
    askedNothing: t("run.endedWhy.askedNothing"),
    codexError: t("run.endedWhy.codexError"),
    laterBuild: t("run.endedWhy.laterBuild"),
    byPerson: t("run.endedWhy.byPerson"),
    forced: t("run.endedWhy.forced"),
    otherApplication: t("run.endedWhy.otherApplication"),
    notPublic: t("run.ended.notPublicSaved"),
    tabCrashed: t("run.endedWhy.tabCrashed"),
    noCv: t("run.endedWhy.noCv"),
    cvHere: t("run.endedWhy.cvHere"),
    noPage: t("run.endedWhy.noPage"),
    providerChanged: t("run.endedWhy.providerChanged"),
    noResults: t("run.endedWhy.noResults"),
  };
}

function Retry({ goesOn }: { readonly goesOn: boolean }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <>
      <SearchedWith />
      <Button icon={goesOn ? Play : RotateCcw} onClick={actions?.tryAgain}>
        {goesOn ? t("run.continue") : t("run.tryAgain")}
      </Button>
    </>
  );
}

/**
 * The person's Codex sends its runs to another provider. ApplyCalm asks once before the first run,
 * and the answer serves CV import too, as the owner chose on 2026-12-02 (ARCHITECTURE §3.3).
 */
export function ProviderCard({ item }: { readonly item: Item<"provider"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <article className={CARD}>
      <h2 className={`flex items-start gap-2 text-pretty ${HEADING}`}>
        <Icon icon={Globe} className="mt-1 text-attention" />
        {t("run.providerTitle")}
      </h2>
      <div className="mt-2">
        <ProviderPlaces provider={item.provider} />
      </div>
      <p className="mt-2 text-small text-pretty text-ink-muted">{t("run.providerWaits")}</p>
      <p className="mt-1 text-small text-pretty text-ink-muted">
        {item.eachTime ? t("import.providerEachTime") : t("import.providerOnce")}
      </p>
      <div className="mt-4">
        <Button kind="main" icon={Send} pointing onClick={actions?.sendToProvider}>
          {t("import.providerYes")}
        </Button>
      </div>
    </article>
  );
}

/**
 * A form a page sent with no press of the person's, which ApplyCalm held, so the tab is theirs.
 * Send it sends that same form once, as the owner chose on 2026-12-04 (ARCHITECTURE §4.4).
 */
export function HeldForm({ item }: { readonly item: Item<"held"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const waitsId = useId();
  const other = item.maybeOther ? t("fork.heldMaybe") : t("fork.heldSent");
  const waits = item.waits ? t("feed.heldWaits") : item.otherSent && other;
  if (item.sent !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.sent} />
        <Icon icon={Send} pointing className="mt-0.5 self-start text-ink-muted" />
        <span>{t("feed.heldSent", { site: item.site })}</span>
      </p>
    );
  if (item.notSent !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.notSent} />
        <Icon icon={Ban} className="mt-0.5 self-start text-ink-muted" />
        <span>{t("feed.heldNotSent", { site: item.site })}</span>
      </p>
    );
  if (item.noAnswer !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.noAnswer} />
        <Icon icon={CircleAlert} className="mt-0.5 self-start text-attention" />
        <span>{t("feed.heldNoAnswer", { site: item.site })}</span>
      </p>
    );
  return (
    <article className={CARD}>
      <h2 className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={CirclePause} className="text-attention" />
        <span>{t("feed.held", { site: item.site })}</span>
      </h2>
      <p className="mt-2 text-body">{t("feed.heldBody")}</p>
      <p className="mt-1 text-small text-ink-muted">{t("feed.heldAsThen")}</p>
      {waits ? (
        <p id={waitsId} className="mt-1 text-small">
          {waits}
        </p>
      ) : null}
      <div className="mt-4">
        <Button
          icon={Send}
          pointing
          // Another application's turn has the tab, or the form is gone, so a press would send
          // nothing (Next 340, Next 344).
          disabled={item.waits ?? item.otherSent ?? item.ending}
          aria-describedby={waits ? waitsId : undefined}
          className="disabled:bg-sunken disabled:text-ink-muted"
          onClick={() => actions?.sendHeldForm(item.form)}
        >
          {t("feed.sendIt")}
        </Button>
      </div>
    </article>
  );
}
