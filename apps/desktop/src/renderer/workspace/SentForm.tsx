// The lines of a form the person sent themselves (PRD, Journey B step 9): the application moved to
// Applied by itself, with the way back, or the site did not say, so the line offers Mark as applied.
import { Briefcase, Send, SquarePen, Undo2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { Button, Icon } from "@applycalm/ui";
import { NextWaiting } from "../turn/WaitingLinks.tsx";
import { PageLink } from "./PageLink.tsx";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";
import { statusMark, statusWord } from "./words.ts";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

/** A line of the feed as the held form's is, with the buttons it still offers under it. */
function Line({
  at,
  mark,
  words,
  children,
}: {
  readonly at: Date;
  readonly mark: ReactNode;
  readonly words: string;
  readonly children?: ReactNode;
}) {
  return (
    <div data-part="sent-form" className="flex flex-col items-start gap-3">
      <p className="flex items-baseline gap-2 text-small">
        <When at={at} />
        {mark}
        <span>{words}</span>
      </p>
      {children}
    </div>
  );
}

type Sent = Item<"applied"> | Item<"maybeSent">;

const isSent = (item: FeedItem): item is Sent =>
  item.kind === "applied" || item.kind === "maybeSent";

/** What `item` tells of a form the person sent, or nothing once it asks no more. */
function wordsOf(t: TFunction, item: Sent): string | undefined {
  if (item.kind === "applied") return t("feed.applied", { site: item.site });
  return item.asks === true ? t("feed.maybeSent", { site: item.site }) : undefined;
}

/**
 * The newest line of a form the person sent, for a screen reader as it comes, since the status
 * changes by itself. A line that was there as the application opened is old, and stays unsaid.
 */
export function SentSaid({ feed }: { readonly feed: readonly FeedItem[] }) {
  const { t } = useTranslation();
  const newest = feed.findLast(isSent);
  const at = newest?.at.getTime();
  const [old] = useState(at);
  return (
    <span data-part="sent-said" aria-live="polite" className="visible sr-only">
      {newest === undefined || at === old ? null : (
        <span key={at} className="block">
          {wordsOf(t, newest)}
        </span>
      )}
    </span>
  );
}

export function AppliedByItself({ item }: { readonly item: Item<"applied"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const { back } = item;
  const mark = statusMark("applied");
  return (
    <Line
      at={item.at}
      mark={<Icon icon={mark.icon} className={`mt-0.5 self-start ${mark.tone}`} />}
      words={t("feed.applied", { site: item.site })}
    >
      {back === undefined ? null : (
        <>
          <p className="text-small text-pretty text-ink-muted">{t("feed.appliedNext")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <NextWaiting />
            <PageLink icon={Briefcase} to="applications" words={t("feed.seeApplications")} />
            <PageLink icon={SquarePen} to="workspace/new" words={t("feed.another")} />
            <Button
              kind="plain"
              size="small"
              icon={Undo2}
              pointing
              onClick={() => actions?.move(back)}
            >
              {t("feed.moveBack", { status: statusWord(t, back) })}
            </Button>
          </div>
        </>
      )}
    </Line>
  );
}

/** What the line says of a form that may have been the application. */
function maybeWords(t: TFunction, { asks, notArrived, site }: Item<"maybeSent">): string {
  if (notArrived === true) return t("feed.saidNotArrived", { site });
  return asks === true ? t("feed.maybeSent", { site }) : t("feed.formSent", { site });
}

/** What the person says of it: that it arrived, or that it did not, so it can be filled again. */
function DidItArrive({ older }: Pick<Item<"maybeSent">, "older">) {
  const { t } = useTranslation();
  const actions = useRunActions();
  const [state, setState] = useState<"saving" | "failed">();
  const lost = async () => {
    if (actions === undefined || state === "saving") return;
    setState("saving");
    try {
      await actions.notArrived();
      setState(undefined);
    } catch (error) {
      // The words beside the button say so. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* The step the person takes next, so the ready card over it leads no more (live-fill.ts). */}
      <Button kind={older ? "quiet" : "main"} onClick={() => actions?.move("applied")}>
        {t("workspace.markApplied")}
      </Button>
      <Button aria-disabled={state === "saving"} onClick={() => void lost()}>
        {t("feed.notArrived")}
      </Button>
      {state === "failed" ? (
        <p role="alert" className="basis-full text-small text-danger">
          {t("feed.notArrivedFailed")}
        </p>
      ) : null}
    </div>
  );
}

export function MaybeSent({ item }: { readonly item: Item<"maybeSent"> }) {
  const { t } = useTranslation();
  return (
    <Line
      at={item.at}
      mark={<Icon icon={Send} pointing className="mt-0.5 self-start text-ink-muted" />}
      words={maybeWords(t, item)}
    >
      {item.asks === true ? <DidItArrive {...(item.older ? { older: item.older } : {})} /> : null}
    </Line>
  );
}
