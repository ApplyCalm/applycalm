// The card that asks about the site of the form the agent is about to fill, and the line it becomes.
import { Check, FilePen, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import type { FeedItem } from "../preview/model.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";
import { siteWords } from "./words.ts";

interface SiteProps {
  readonly item: Extract<FeedItem, { kind: "site" }>;
}

/** What a job board's card asks the person to check, and what a yes can cost them there. */
function BoardWords() {
  const { t } = useTranslation();
  return (
    <>
      <p className="mt-3 text-body text-pretty">{t("site.board")}</p>
      <p className="mt-3 flex gap-2 text-body">
        <Icon icon={TriangleAlert} className="mt-1 text-attention" />
        <span className="min-w-0 text-pretty">{t("site.boardRisk")}</span>
      </p>
    </>
  );
}

/** Why the person fills a government portal, and what to check before the agent may. */
function PortalWords() {
  const { t } = useTranslation();
  return (
    <>
      <p className="mt-3 text-body text-pretty">{t("site.portal")}</p>
      <p className="mt-3 text-body text-pretty">{t("site.portalCheck")}</p>
    </>
  );
}

/** Sends the person's word on the site of `item`, or a change of it, or nothing in the preview. */
function useAnswer({ domain, at }: SiteProps["item"]) {
  const actions = useRunActions();
  return (confirmed: boolean, change = false) =>
    actions === undefined || domain === undefined
      ? undefined
      : () =>
          actions.answerSite({
            domain,
            asked: at.toISOString(),
            confirmed,
            ...(change ? { change } : {}),
          });
}

/** The two answers. By hand comes first on a portal, as the agent can type no national number. */
function Answers({ item }: SiteProps) {
  const { t } = useTranslation();
  const words = siteWords(t, item);
  const answer = useAnswer(item);
  if (item.portal)
    return (
      <div className="mt-4 flex flex-wrap gap-2">
        <Button kind="main" onClick={answer(false)}>
          {words.reject}
        </Button>
        <Button icon={FilePen} onClick={answer(true)}>
          {words.confirm}
        </Button>
      </div>
    );
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button
        kind="main"
        icon={item.board || item.framed ? FilePen : ShieldCheck}
        onClick={answer(true)}
      >
        {words.confirm}
      </Button>
      <Button onClick={answer(false)}>{words.reject}</Button>
    </div>
  );
}

/** What the person said, with the other way to apply to a portal beside it while it can change. */
function Answered({ item }: SiteProps) {
  const { t } = useTranslation();
  const words = siteWords(t, item);
  const answer = useAnswer(item);
  const yes = item.answer === "yes";
  return (
    <p className="flex min-w-0 items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon
        icon={yes ? Check : X}
        className={`mt-0.5 self-start ${yes ? "text-success" : "text-ink-muted"}`}
      />
      {/* A site or a button that does not fit beside the words takes the next line. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span>{yes ? words.confirmed : words.refused}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.address}</bdi>
        {item.change ? (
          <Button size="small" className="mt-1" onClick={answer(!yes, true)}>
            {yes ? words.reject : t("site.portalToAgent")}
          </Button>
        ) : null}
      </span>
    </p>
  );
}

/** The site of the form the agent is about to fill, which the person confirms once per application. */
export function SiteCard({ item }: SiteProps) {
  const { t } = useTranslation();
  if (item.answer !== undefined) return <Answered item={item} />;
  return (
    <article className={CARD}>
      <h2 className={HEADING}>{siteWords(t, item).question}</h2>
      {/* The host the person confirms shows whole, where no scroll hides its end. */}
      <p className="mt-3 text-body font-medium break-all">
        <bdi>{item.domain}</bdi>
      </p>
      {/* A long address scrolls inside, so the buttons stay close under the host. */}
      <div
        role="region"
        aria-label={t("site.address")}
        tabIndex={0}
        dir="ltr"
        className={`mt-2 max-h-32 overflow-y-auto rounded-control bg-sunken px-3 py-2 text-small break-all ${FOCUS}`}
      >
        {item.address}
      </div>
      {item.portal ? <PortalWords /> : item.board ? <BoardWords /> : null}
      {item.framed ? <p className="mt-3 text-body text-pretty">{t("site.framed")}</p> : null}
      {item.ashby ? <p className="mt-3 text-body text-pretty">{t("site.ashby")}</p> : null}
      <Answers item={item} />
    </article>
  );
}
