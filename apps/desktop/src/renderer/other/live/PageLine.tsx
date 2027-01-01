// The one row under the bar: who has the page, what became of what the person did, or that the other
// computer is away. It is always there, as the page would change its size with it.
import type { Line } from "@applycalm/core/phone-side/live/line";
import { Button, Icon } from "@applycalm/ui";
import { Send, ShieldCheck } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { PairedComputer } from "../../../shared/other-computer.ts";
import { ROW } from "../../workspace/PointBar.tsx";
import { nameIn, needMark } from "../other-words.ts";
import { lineHelp } from "../away-words.ts";
import { Help, lostWords, SeeUpdates, TryNow } from "../Reached.tsx";
import { lineLook } from "./line-looks.ts";

/** The site card's question, asked where the person looks at the site. */
export interface SiteAsk {
  readonly off: boolean;
  readonly answers: (confirmed: boolean) => void;
}

interface PageLineProps {
  readonly view: PairedComputer;
  /** Whether the connection is gone for longer than a moment. */
  readonly closed: boolean;
  readonly line: Line | undefined;
  readonly ask: SiteAsk | undefined;
  /** Asks about the form that waits for Send it, while the person has its page. */
  readonly onSend: (() => void) | undefined;
  /** Whether no button's answer is still to come. */
  readonly ready: boolean;
}

interface RowProps extends Pick<ReturnType<typeof lineLook>, "icon" | "tone" | "words"> {
  /** What to check or to know besides, where the words alone leave the person without a next step. */
  readonly help?: ComponentProps<typeof Help>["of"];
  readonly children?: ReactNode;
}

function Row({ icon, tone, words, help, children }: RowProps) {
  return (
    <div data-part="page-line" className={`${ROW} flex-wrap gap-x-3 gap-y-2`}>
      {/* As high as a button, or the page would change its size as one comes or goes. */}
      <div role="status" className="flex min-h-8 min-w-0 flex-1 basis-80 items-center">
        <div className="flex min-w-0 items-start gap-2">
          <Icon icon={icon} className={`mt-0.5 ${tone}`} />
          <div className="min-w-0 text-pretty wrap-anywhere">
            <p>{words}</p>
            <Help of={help} look="mt-1" />
          </div>
        </div>
      </div>
      {children === undefined ? null : (
        <span className="flex flex-wrap items-center gap-2">{children}</span>
      )}
    </div>
  );
}

function Asks({ off, answers }: SiteAsk) {
  const { t } = useTranslation();
  return (
    <>
      <Button
        kind="main"
        size="small"
        icon={ShieldCheck}
        disabled={off}
        onClick={() => answers(true)}
      >
        {t("site.confirm")}
      </Button>
      <Button size="small" disabled={off} onClick={() => answers(false)}>
        {t("site.reject")}
      </Button>
    </>
  );
}

export function PageLine({ view, closed, line, ask, onSend, ready }: PageLineProps) {
  const { t } = useTranslation();
  const computer = nameIn(t, view);
  const { connection } = view;
  if (closed && connection !== "open") {
    const lost = lostWords(t, { ...view, connection }, computer);
    // What became of the last press comes first, as the form itself may be out.
    const last = line === undefined ? undefined : lineLook(t, line, computer).words;
    const help = lineHelp(view, "help" in lost ? lost.help : [], last);
    return (
      <Row {...lost} help={help}>
        {connection === "calling" ? undefined : <TryNow />}
        <SeeUpdates view={view} />
      </Row>
    );
  }
  if (ask !== undefined)
    return (
      <Row {...needMark({ kind: "site" })} words={t("site.question")}>
        <Asks {...ask} />
      </Row>
    );
  return (
    <Row {...lineLook(t, line, computer)}>
      {onSend === undefined ? undefined : (
        <Button kind="main" size="small" icon={Send} pointing disabled={!ready} onClick={onSend}>
          {t("feed.sendIt")}
        </Button>
      )}
    </Row>
  );
}
