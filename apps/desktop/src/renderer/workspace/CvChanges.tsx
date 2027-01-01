import { FileCheck, RotateCw, Send } from "lucide-react";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { clock } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { FeedItem } from "../preview/model.ts";
import { asksToCompare, CompareRow } from "./CompareRow.tsx";
import { ApprovedFile, CvFile } from "./CvFile.tsx";
import { type CvKeep, cvWaits, useCvKeep } from "./cv-keep.ts";
import { CvSheet } from "./CvSheet.tsx";
import { useRunActions } from "./run-actions.ts";
import { ProfileLink } from "./RunFixes.tsx";
import { BringBackRow, BroughtRow, ChooseAnother } from "./ForkCvRow.tsx";
import { Button, FOCUS } from "@applycalm/ui";

type CvItem = Omit<Extract<FeedItem, { kind: "cv" }>, "at" | "kind">;
function failureWords(failure: CvKeep["failure"], t: TFunction) {
  if (failure === "changed") return t("cv.changed");
  return failure === "send" ? t("cv.sendFailed") : t("cv.saveFailed");
}

/** Says that the comments sent have no answer yet, and which button of the feed sends them again. */
function Unanswered({ press }: { readonly press: NonNullable<CvItem["unanswered"]> }) {
  const { t } = useTranslation();
  const away = useRunActions()?.away === true && press !== "later";
  const words = {
    tryAgain: t("cv.unansweredTryAgain"),
    goOn: t("cv.unansweredGoOn"),
    later: t("cv.unansweredYet"),
  };
  return (
    <p className="text-small text-ink-muted">{away ? t("cv.unansweredAway") : words[press]}</p>
  );
}

interface ApprovalProps {
  readonly item: CvItem;
  readonly unchanged: boolean;
  /** The step's one main action is another one, before the approval. */
  readonly second: boolean;
  readonly pages: ReactNode;
}

function CvApproval({ item, unchanged, second, pages }: ApprovalProps) {
  const { t } = useTranslation();
  const live = useCvKeep();
  if (live?.reload) {
    return (
      <>
        <p role="alert" className="text-small text-danger">
          {t("cv.reloadFailed")}
        </p>
        <Button kind="main" icon={RotateCw} className="self-start" onClick={live.reload}>
          {t("cv.reload")}
        </Button>
      </>
    );
  }
  return (
    <>
      {item.unanswered === undefined ? null : <Unanswered press={item.unanswered} />}
      {live === undefined || item.original === undefined ? null : (
        <CvFile original={item.original} unchanged={unchanged} live={live} />
      )}
      {pages}
      {item.saveFailed || live?.failure ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-small text-danger">
            {failureWords(live?.failure ?? null, t)}
          </p>
          {live?.failure === "changed" ? <ProfileLink part="/contact" /> : null}
        </div>
      ) : null}
      {/* Once the person wrote a comment, sending it is the step's one main action. */}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          kind={live?.commented || second ? "quiet" : "main"}
          icon={FileCheck}
          onClick={live?.approve}
          disabled={cvWaits(live)}
        >
          {t("workspace.approveCv")}
        </Button>
        {live?.commented ? (
          <Button kind="main" icon={Send} pointing onClick={live.send} disabled={cvWaits(live)}>
            {t("cv.sendComments")}
          </Button>
        ) : null}
      </div>
    </>
  );
}

/** Whether the agent proposed no change to the CV. */
const asItIs = ({ sections }: CvItem) =>
  sections.every(({ lines }) => lines.every((line) => line.change === undefined));

/** Whether a change of `item` is off, by the person's switch on the live card. */
const someOff = ({ sections }: CvItem, live: CvKeep | undefined) =>
  sections.some(({ lines }) =>
    lines.some(({ change }) => {
      if (change === undefined) return false;
      return !(change.index === undefined
        ? change.kept
        : (live?.kept(change.index) ?? change.kept));
    }),
  );

/** The card's name with when its CV was approved. In a copy, the way to another CV stands here. */
function CardHeading({ item }: { readonly item: CvItem }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        data-card="cv"
        tabIndex={-1}
        className={`rounded-control text-heading font-medium ${FOCUS}`}
      >
        {t("cv.title")}
      </h2>
      {item.approvedAt === undefined ? null : (
        <p className="text-small text-ink-muted">
          {t("cv.approvedAt", { time: clock(item.approvedAt, locale) })}
        </p>
      )}
      {item.fork?.chooseAnother ? <ChooseAnother /> : null}
    </div>
  );
}

interface CvChangesProps {
  readonly item: CvItem;
  /** What to know of the page that shows, where it is not the whole CV. */
  readonly about?: ReactNode;
  /** The way to the pages of the file that goes, where the card has one. */
  readonly pages?: ReactNode;
  /** Another card of the page has the step's one main action. */
  readonly second?: boolean;
}

/**
 * The first moment: the tailored CV as a printed page, each change marked in the margin with
 * the profile entry it comes from, a switch to keep or drop it until the CV is approved, and the
 * person's comment on it, which asks the agent to propose its changes again.
 */
export function CvChanges({ item, about, pages, second = false }: CvChangesProps) {
  const { t } = useTranslation();
  const approved = item.approvedAt !== undefined;
  const settled = approved ? "approved" : item.revising && "revising";
  const unchanged = asItIs(item);
  const live = useCvKeep();
  const { fork = {} } = item;
  // Once the person wrote a comment, sending it comes first, as below.
  const compares = settled === undefined && !live?.commented && asksToCompare(fork.compare);
  return (
    <section className="flex flex-col gap-3">
      <CardHeading item={item} />
      {fork.compare === undefined ? null : <CompareRow compare={fork.compare} main={compares} />}
      {fork.brought === undefined ? null : <BroughtRow {...fork.brought} />}
      {unchanged && !approved ? (
        <p className="text-small text-ink-muted">{t("cv.unchanged")}</p>
      ) : null}
      {about}
      {item.sections.length === 0 ? null : <CvSheet item={item} settled={settled} />}
      {settled === "revising" ? (
        <p role="status" className="text-small text-ink-muted">
          {t("cv.revising")}
        </p>
      ) : null}
      {item.file === undefined ? null : <ApprovedFile {...item.file} />}
      {settled === undefined ? (
        <CvApproval {...{ item, unchanged, pages }} second={second || compares} />
      ) : null}
      {fork.bringBack === undefined ? null : (
        // Once the CV is approved, only the changes kept go along.
        <BringBackRow {...fork.bringBack} someOff={!approved && someOff(item, live)} />
      )}
    </section>
  );
}
