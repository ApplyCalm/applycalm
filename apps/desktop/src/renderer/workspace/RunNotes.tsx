import { Ban, CircleAlert, CirclePause, Globe, Hand, RotateCcw, Send, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FeedItem, RunEnd } from "../preview/model.ts";
import { Button, ContentText, Icon } from "@applycalm/ui";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

// A pending proposal returns after the person corrects the CV. Only a failed start needs a retry.
const NO_RETRY: readonly RunEnd[] = [
  "tookControl",
  "notPublicQuestion",
  "notPublicSaved",
  "excludedCvCard",
];

/**
 * The run ended before its work was done: why, what to do, and Try again, as the owner chose on
 * 2026-12-02. Codex's reasons take CV import's approved words. An error Codex ended on shows what
 * Codex said, as T3 Code shows a provider's failure: as text, never as a link. Where Try again
 * would start no turn, the end says only why.
 */
export function RunEnded({ item }: { readonly item: Item<"ended"> }) {
  const actions = useRunActions();
  const words = useEndWords(actions?.pi);
  const why = useWhyWords(words, actions?.pi);
  const retryOff = actions?.retryOff === true;
  // The person's own Stop, Take control or work on another application is no fault: a quiet mark.
  const byPerson = ["byPerson", "tookControl", "otherApplication"].includes(item.reason);
  const mark = item.reason === "tookControl" ? Hand : byPerson ? Square : CircleAlert;
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.at} />
        <Icon
          icon={mark}
          className={`mt-0.5 self-start ${byPerson ? "text-ink-muted" : "text-attention"}`}
        />
        <span>{(retryOff ? why : words)[item.reason]}</span>
      </p>
      {item.said === undefined ? null : <Said reason={item.reason} said={item.said} />}
      {retryOff || NO_RETRY.includes(item.reason) ? null : <Retry />}
    </div>
  );
}

/** Each reason's words by its whole key, so every message is found where it is used. */
function useEndWords(pi: boolean | undefined): Record<RunEnd, string> {
  const { t } = useTranslation();
  return {
    piEffort: t("run.ended.piEffort"),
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
    modelNotListed: t("run.ended.modelNotListed"),
    picturesUnsupported: pi ? t("run.ended.piPictures") : t("run.ended.picturesUnsupported"),
    stopped: t("run.ended.stopped"),
    codexError: t("run.ended.codexError"),
    byPerson: t("run.ended.byPerson"),
    noCv: t("run.ended.noCv"),
    excludedCv: t("run.ended.excludedCv"),
    excludedCvCard: t("run.ended.excludedCv"),
    tookControl: t("run.ended.tookControl"),
    otherApplication: t("run.ended.otherApplication"),
    notPublic: t("run.ended.notPublic"),
    notPublicQuestion: t("run.ended.notPublicQuestion"),
    notPublicSaved: t("run.ended.notPublicSaved"),
    noPage: t("run.ended.noPage"),
    noResults: t("run.ended.noResults"),
    laterBuild: t("run.ended.laterBuild"),
  };
}

/** Each reason's words without the step of pressing Try again, for an end Try again can't follow. */
function useWhyWords(
  words: Record<RunEnd, string>,
  pi: boolean | undefined,
): Record<RunEnd, string> {
  const { t } = useTranslation();
  return {
    ...words,
    codexMissing: t("run.endedWhy.codexMissing"),
    codexVersion: t("run.endedWhy.codexVersion"),
    signedOut: t("run.endedWhy.signedOut"),
    signInLocked: t("run.endedWhy.signInLocked"),
    serverName: t("run.endedWhy.serverName"),
    homeChanged: t("run.endedWhy.homeChanged"),
    folderUnusable: t("run.endedWhy.folderUnusable"),
    accountFolderChanged: t("run.endedWhy.accountFolderChanged"),
    modelNotListed: t("run.endedWhy.modelNotListed"),
    piEffort: t("run.endedWhy.piEffort"),
    piStopped: t("run.endedWhy.piStopped"),
    picturesUnsupported: pi ? t("run.endedWhy.piPictures") : t("run.endedWhy.picturesUnsupported"),
    stopped: t("run.endedWhy.stopped"),
    codexError: t("run.endedWhy.codexError"),
    laterBuild: t("run.endedWhy.laterBuild"),
    byPerson: t("run.endedWhy.byPerson"),
    otherApplication: t("run.endedWhy.otherApplication"),
    notPublic: t("run.ended.notPublicSaved"),
    noCv: t("run.endedWhy.noCv"),
    noPage: t("run.endedWhy.noPage"),
    providerChanged: t("run.endedWhy.providerChanged"),
    noResults: t("run.endedWhy.noResults"),
  };
}

/** What the agent said as its run ended. A newer build may have ended any agent's run, not Codex's. */
function Said({ reason, said }: { readonly reason: RunEnd; readonly said: string }) {
  const { t } = useTranslation();
  return (
    <div className="border-s-2 border-line-strong ps-3 text-small">
      <p className="text-ink-muted">
        {reason === "laterBuild" ? t("run.ended.agentSaid") : t("run.ended.codexSaid")}
      </p>
      <ContentText className="wrap-anywhere whitespace-pre-wrap">{said}</ContentText>
    </div>
  );
}

function Retry() {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <>
      {actions?.searchModel ? (
        <p className="text-small text-ink-muted wrap-anywhere">
          {t("run.searchRetry", { model: actions.searchModel })}
        </p>
      ) : null}
      <Button icon={RotateCcw} onClick={actions?.tryAgain}>
        {t("run.tryAgain")}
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
      <h2 className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={Globe} className="text-attention" />
        {t("import.providerTitle")}
      </h2>
      <p className="mt-2 text-body">{t("run.providerAsk", { provider: item.provider })}</p>
      <p className="mt-1 text-small text-ink-muted">{t("import.providerOnce")}</p>
      <div className="mt-4">
        <Button kind="main" onClick={actions?.sendToProvider}>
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
      <div className="mt-4">
        <Button icon={Send} pointing onClick={() => actions?.sendHeldForm(item.form)}>
          {t("feed.sendIt")}
        </Button>
      </div>
    </article>
  );
}
