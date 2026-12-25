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

type NotPortalProps = SiteProps & Pick<ButtonProps, "kind" | "size" | "className" | "onClick">;

/** Says that the site is no portal, with what ApplyCalm then does as the button's description. */
function NotPortal({ item, ...button }: NotPortalProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <Button {...button} {...(item.onBoard ? {} : { "aria-describedby": id })}>
        {t("site.portalNotOne")}
      </Button>
      {/* A job board that is no portal gets the board's own card first, which says what follows. */}
      {item.onBoard ? null : (
        <p id={id} className="basis-full text-small text-pretty text-ink-muted">
          {t("site.portalNotOneHint")}
        </p>
      )}
    </>
  );
}

/** Takes back what the person said of a portal, on a line of its own under it. */
function TakeBack({ item }: SiteProps) {
  const { t } = useTranslation();
  const answer = useAnswer(item);
  const button = { kind: "plain", size: "small", className: "-ms-2" } as const;
  return (
    <span className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 pt-2">
      {item.answer === "yes" ? (
        <Button {...button} icon={UserPen} onClick={answer(false, true)}>
          {t("site.boardReject")}
        </Button>
      ) : (
        <NotPortal {...button} item={item} onClick={answer(true, true)} />
      )}
    </span>
  );
}

/** The two answers. On a portal the person applies by hand, or says that the site is none. */
function Answers({ item }: SiteProps) {
  const { t } = useTranslation();
  const words = siteWords(t, item);
  const answer = useAnswer(item);
  if (item.portal)
    return (
      <div className="mt-4 flex flex-wrap gap-x-2 gap-y-3">
        <Button kind="main" icon={UserPen} onClick={answer(false)}>
          {words.reject}
        </Button>
        <NotPortal item={item} onClick={answer(true)} />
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

/** The icon of the answered line. Neither answer about a portal is a success or a refusal. */
function answerIcon({ portal, answer }: SiteProps["item"]) {
  const yes = answer === "yes";
  if (portal) return { icon: yes ? Check : UserPen, tone: "text-ink-muted" };
  return yes ? { icon: Check, tone: "text-success" } : { icon: X, tone: "text-ink-muted" };
}

/** What the person said, and for a portal, while they can, the button that takes it back. */
function Answered({ item }: SiteProps) {
  const { t } = useTranslation();
  const words = siteWords(t, item);
  const { icon, tone } = answerIcon(item);
  return (
    <div className="flex min-w-0 items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={icon} className={`mt-0.5 self-start ${tone}`} />
      {/* A site that does not fit beside the words takes the next line. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span>{item.answer === "yes" ? words.confirmed : words.refused}</span>
        {/* A portal's line has a button that lets the agent in, so its host shows whole there too. */}
        <bdi className={`min-w-0 text-ink-muted ${item.portal ? "break-all" : "truncate"}`}>
          {item.portal ? (item.domain ?? item.address) : item.address}
        </bdi>
        {item.change ? <TakeBack item={item} /> : null}
      </span>
    </div>
  );
}

/** The site of the form the agent is about to fill, which the person confirms once per application. */
export function SiteCard({ item }: SiteProps) {
  const { t } = useTranslation();
  if (item.answer !== undefined) return <Answered item={item} />;
  return (
    <article className={CARD} data-part="site-ask">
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
