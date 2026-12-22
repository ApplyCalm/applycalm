// The lines of a form the person sent themselves (PRD, Journey B step 9): the application moved to
// Applied by itself, with the way back, or the site did not say, so the line offers Mark as applied.
import { Send, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FeedItem } from "../preview/model.ts";
import { Button, Icon } from "@applycalm/ui";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";
import { statusMark, statusWord } from "./words.ts";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

/** A line of the feed as the held form's is, with the one button it still offers under it. */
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
        <Button icon={Undo2} pointing onClick={() => actions?.move(back)}>
          {t("feed.moveBack", { status: statusWord(t, back) })}
        </Button>
      )}
    </Line>
  );
}

export function MaybeSent({ item }: { readonly item: Item<"maybeSent"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <Line
      at={item.at}
      mark={<Icon icon={Send} pointing className="mt-0.5 self-start text-ink-muted" />}
      words={
        item.asks === true
          ? t("feed.maybeSent", { site: item.site })
          : t("feed.formSent", { site: item.site })
      }
    >
      {item.asks === true ? (
        <Button onClick={() => actions?.move("applied")}>{t("workspace.markApplied")}</Button>
      ) : null}
    </Line>
  );
}
