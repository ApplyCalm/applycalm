// The card that asks about the site of the form the agent is about to fill, and the line it becomes.
import { Check, FilePen, ShieldCheck, TriangleAlert, UserPen, X } from "lucide-react";
import { type ComponentProps, useId } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import type { FeedItem } from "../preview/model.ts";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";
import { siteWords } from "./words.ts";

type ButtonProps = ComponentProps<typeof Button>;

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

/** Says that the site is no portal, with what ApplyCalm then does as the button's description. */
function NotPortal({ hint, ...button }: Pick<ButtonProps, "size" | "onClick"> & { hint: string }) {
  const { t } = useTranslation();
  return (
    <Button {...button} aria-describedby={hint}>
      {t("site.portalNotOne")}
    </Button>
  );
}

/** What ApplyCalm does once the person says that the site is no portal. */
function NotPortalHint({ id, className = "" }: { id: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <p id={id} className={`text-small text-pretty text-ink-muted ${className}`}>
      {t("site.portalNotOneHint")}
    </p>
  );
}

/** The two answers. On a portal the person applies by hand, or says that the site is none. */
function Answers({ item }: SiteProps) {
  const { t } = useTranslation();
  const hint = useId();
  const words = siteWords(t, item);
  const answer = useAnswer(item);
  if (item.portal)
    return (
      <>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button kind="main" icon={UserPen} onClick={answer(false)}>
            {words.reject}
          </Button>
          <NotPortal hint={hint} onClick={answer(true)} />
        </div>
        <NotPortalHint id={hint} className="mt-3" />
      </>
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

/** What the person said, and while they can take it back, whether the site is a portal beside it. */
function Answered({ item }: SiteProps) {
  const { t } = useTranslation();
  const hint = useId();
  const words = siteWords(t, item);
  const answer = useAnswer(item);
  const yes = item.answer === "yes";
  return (
    <div className="flex min-w-0 items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon
        icon={yes ? Check : X}
        className={`mt-0.5 self-start ${yes ? "text-success" : "text-ink-muted"}`}
      />
      {/* A site or a button that does not fit beside the words takes the next line. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span>{yes ? words.confirmed : words.refused}</span>
        <bdi className="min-w-0 truncate text-ink-muted">{item.address}</bdi>
        {item.change && yes ? (
          <Button size="small" className="mt-1" onClick={answer(false, true)}>
            {t("site.portalIsOne")}
          </Button>
        ) : null}
        {item.change && !yes ? (
          <span className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 pt-1">
            <NotPortal size="small" hint={hint} onClick={answer(true, true)} />
            <NotPortalHint id={hint} />
          </span>
        ) : null}
      </span>
    </div>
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
      {item.portal ? <p className="mt-3 text-body text-pretty">{t("site.portal")}</p> : null}
      {item.board && !item.portal ? <BoardWords /> : null}
      {item.framed ? <p className="mt-3 text-body text-pretty">{t("site.framed")}</p> : null}
      {item.ashby ? <p className="mt-3 text-body text-pretty">{t("site.ashby")}</p> : null}
      <Answers item={item} />
    </article>
  );
}
