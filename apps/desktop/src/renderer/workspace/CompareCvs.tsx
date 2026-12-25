// The two versions of a CV that two models made, side by side, for the person to keep one
// (T3_FEATURES row 36).
import { Button, Dialog } from "@applycalm/ui";
import { Check, Trash2 } from "lucide-react";
import { type ReactNode, use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CvPair, CvVersion } from "../../shared/two-models.ts";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";
import { useLanguage } from "../i18n.ts";
import { AgentName } from "./AgentName.tsx";
import { CvSheet } from "./CvSheet.tsx";
import { whyNot } from "./fork-words.ts";
import { wordsOf } from "./live-agent.ts";
import { CvKeepContext } from "./cv-keep.ts";
import { cvCard } from "./live-cv.ts";
import { CompareContext, type Compared, useComparison } from "./use-comparison.ts";

type Pair = NonNullable<CvPair>;
type Kept = Extract<Compared, { step: "kept" }>;
type Choosing = Extract<Compared, { step: "choose" }>;

interface ColumnProps {
  readonly version: CvVersion;
  readonly name: string;
  readonly busy: boolean;
  /** Why this version can't be kept now, if so. */
  readonly refused?: string | undefined;
  readonly onKeep: () => void;
}

/** One version: its application, its model, the button that keeps it, and the CV with its marks. */
function Column({ version, name, busy, refused, onKeep }: ColumnProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { agent, card } = version;
  return (
    <section aria-label={name} className="row-span-2 grid min-w-0 grid-rows-subgrid gap-3">
      {/* Stays in sight as the person reads down the two, and hides the sheet that passes under it. */}
      <div className="sticky -top-1 z-10 flex flex-col items-start gap-2 bg-raised pb-2">
        <div className="min-w-0 max-w-full">
          <h3 className="text-body font-medium wrap-anywhere">
            <bdi>{name}</bdi>
          </h3>
          <p className="text-small text-ink-muted">
            {agent === null ? t("twoModels.noModel") : <AgentName agent={wordsOf(agent)} wrap />}
          </p>
        </div>
        <Button
          icon={Check}
          aria-label={t("twoModels.keepNamed", { name: isolated(name) })}
          disabled={busy || refused !== undefined}
          onClick={onKeep}
        >
          {t("twoModels.keep")}
        </Button>
        {refused === undefined ? null : <p className="text-small text-ink-muted">{refused}</p>}
      </div>
      <CvSheet item={cvCard(new Date(0), card, language)} settled="compared" />
    </section>
  );
}

/** Each version by its application's name, or as a new application until its job is read. */
const useNames = () => {
  const { t } = useTranslation();
  return ({ first, fork }: Pair) => ({
    first: first.name ?? t("start.newApplication"),
    fork: fork.name ?? t("start.newApplication"),
  });
};

interface ChooseProps {
  readonly shown: Choosing;
  readonly keep: (pair: Pair, kept: Kept["kept"]) => Promise<void>;
  readonly onClose: (event: Event) => void;
}

function Choose({ shown, keep, onClose }: ChooseProps) {
  const { t } = useTranslation();
  const { pair, busy, failed } = shown;
  const names = useNames()(pair);
  const refused =
    pair.refused === undefined ? undefined : whyNot(t, pair.refused, isolated(names.first));
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("twoModels.compareTitle")}
      description={t("twoModels.compareIntro")}
      footer={
        <Button onClick={(event) => onClose(event.nativeEvent)}>{t("twoModels.close")}</Button>
      }
    >
      <CoversPage />
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("fork.failed")}
        </p>
      ) : null}
      {/* The switches of the card behind the dialog are not of these two versions. */}
      <CvKeepContext value={undefined}>
        <div className="grid grid-cols-2 grid-rows-[auto_1fr] gap-x-6">
          <Column
            version={pair.first}
            name={names.first}
            busy={busy}
            onKeep={() => void keep(pair, "first")}
          />
          <Column
            version={pair.fork}
            name={names.fork}
            {...{ busy, refused }}
            onKeep={() => void keep(pair, "fork")}
          />
        </div>
      </CvKeepContext>
    </Dialog>
  );
}

interface KeptProps {
  readonly shown: Kept;
  readonly finish: (pair: Pair, name: string, deletes: boolean, event: Event) => void;
}

/** Once the person kept a version: the second application can go with one press, or stay. */
function AfterKept({ shown, finish }: KeptProps) {
  const { t } = useTranslation();
  const { pair, kept } = shown;
  const names = useNames()(pair);
  const [first, fork] = [isolated(names.first), isolated(names.fork)];
  const done = (deletes: boolean, event: Event) => finish(pair, names.fork, deletes, event);
  return (
    <Dialog
      open
      narrow
      onClose={(event) => done(false, event)}
      title={t("twoModels.keptTitle")}
      footer={
        <>
          <Button onClick={(event) => done(false, event.nativeEvent)}>
            {t("twoModels.keepBoth")}
          </Button>
          <Button kind="danger" icon={Trash2} onClick={(event) => done(true, event.nativeEvent)}>
            {t("twoModels.deleteFork")}
          </Button>
        </>
      }
    >
      <CoversPage />
      <p>
        {kept === "first"
          ? t("twoModels.keptFirst", { name: first })
          : t("twoModels.keptFork", { name: first })}
      </p>
      <p>{t("twoModels.deleteAsk", { name: fork })}</p>
      <p className="text-ink-muted">{t("commands.deleteGoes")}</p>
      <p className="font-medium">{t("remove.final")}</p>
    </Dialog>
  );
}

interface CompareCvsProps {
  readonly application: string;
  readonly onClose: (event: Event) => void;
}

function CompareCvs({ application, onClose }: CompareCvsProps) {
  const { t } = useTranslation();
  const { shown, keep, finish } = useComparison(application, onClose);
  if (shown.step === "choose") return <Choose {...{ shown, keep, onClose }} />;
  if (shown.step === "kept") return <AfterKept {...{ shown, finish }} />;
  // The read takes a moment at most, so nothing flashes up for it.
  if (shown.step === "reading") return null;
  return (
    <Dialog
      open
      narrow
      onClose={onClose}
      title={t("twoModels.compareTitle")}
      footer={
        <Button onClick={(event) => onClose(event.nativeEvent)}>{t("twoModels.close")}</Button>
      }
    >
      <CoversPage />
      <p>{shown.step === "gone" ? t("twoModels.gone") : t("twoModels.readFailed")}</p>
    </Dialog>
  );
}

interface ComparingProps {
  readonly application: string;
  readonly children: ReactNode;
}

/**
 * Holds the comparison over the Workspace, as the card that opens it goes when the CV of the fork
 * takes its place.
 */
export function Comparing({ application, children }: ComparingProps) {
  const dismissed = use(CommandDismissed);
  const [open, setOpen] = useState(false);
  const compare = useCallback(() => setOpen(true), []);
  // The second press of a double click must not reach the employer's page.
  const close = (event: Event) => {
    dismissed?.(event);
    setOpen(false);
  };
  return (
    <CompareContext value={compare}>
      {children}
      {open ? <CompareCvs application={application} onClose={close} /> : null}
    </CompareContext>
  );
}
