// The two versions of a CV that two models made, side by side, for the person to keep one
// (T3_FEATURES row 36).
import { Button, Dialog } from "@applycalm/ui";
import { Trash2 } from "lucide-react";
import { type ReactNode, use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage, useCommandCover } from "../frame/covered.ts";
import { CompareColumns } from "./CompareColumns.tsx";
import { CvKeepContext, useMoved } from "./cv-keep.ts";
import { whyNot } from "./fork-words.ts";
import { CompareContext, type Compared, type Pair, useComparison } from "./use-comparison.ts";

type Kept = Extract<Compared, { step: "kept" }>;
type Choosing = Extract<Compared, { step: "choose" }>;

interface ChooseProps {
  readonly application: string;
  readonly shown: Choosing;
  readonly keep: (pair: Pair, kept: Kept["kept"], event: Event) => Promise<void>;
  readonly onClose: (event: Event) => void;
}

function Choose({ application, shown, keep, onClose }: ChooseProps) {
  const { t } = useTranslation();
  const { pair, busy, notice } = shown;
  const name = isolated(pair.first.name ?? t("start.newApplication"));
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
      {notice === undefined ? null : (
        <p role="alert" className="text-small text-danger">
          {notice === "changed" ? t("twoModels.moved") : t("fork.failed")}
        </p>
      )}
      {/* The switches of the card behind the dialog are not of these two versions. */}
      <CvKeepContext value={undefined}>
        <CompareColumns
          {...{ pair, application, busy }}
          refused={pair.refused && whyNot(t, pair.refused, name)}
          onKeep={(kept, event) => void keep(pair, kept, event)}
        />
      </CvKeepContext>
    </Dialog>
  );
}

/** Which application has the version kept, and what comes next there. */
function Where({ pair, kept }: Pick<Kept, "pair" | "kept">) {
  const { t } = useTranslation();
  const { first, fork } = pair;
  const moved = useMoved(fork.id, fork.proposal);
  const name = isolated(first.name ?? t("start.newApplication"));
  if (kept === "first")
    return (
      <p>
        {first.kept === undefined
          ? t("twoModels.keptFirst", { name })
          : t("twoModels.keptApproved", { name })}
      </p>
    );
  const someOff = fork.kept === undefined && [...moved.values()].includes(false);
  return (
    <>
      <p>{t("twoModels.keptFork", { name })}</p>
      {someOff ? <p>{t("twoModels.keptAll")}</p> : null}
    </>
  );
}

interface KeptProps {
  readonly shown: Kept;
  /** The second press of a double click on "Keep this version" would land here. */
  readonly held: boolean;
  readonly finish: (pair: Pair, name: string, deletes: boolean, event: Event) => void;
}

/** Once the person kept a version: the copy can go with one press, or stay. */
function AfterKept({ shown, held, finish }: KeptProps) {
  const { t } = useTranslation();
  const { pair, kept } = shown;
  const name = pair.fork.name ?? t("start.newApplication");
  const done = (deletes: boolean, event: Event) => finish(pair, name, deletes, event);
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
          <Button
            kind="danger"
            icon={Trash2}
            onClick={(event) => {
              if (!held) done(true, event.nativeEvent);
            }}
          >
            {t("twoModels.deleteFork")}
          </Button>
        </>
      }
    >
      <CoversPage />
      <Where pair={pair} kept={kept} />
      <p>{t("twoModels.deleteAsk", { name: isolated(name) })}</p>
      <p className="text-ink-muted">{t("twoModels.deleteGoes")}</p>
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
  const { held, dismissed } = useCommandCover();
  const { shown, keep, finish } = useComparison(application, onClose, dismissed);
  if (shown.step === "choose") return <Choose {...{ application, shown, keep, onClose }} />;
  if (shown.step === "kept") return <AfterKept {...{ shown, held, finish }} />;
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
 * Holds the comparison over the Workspace, as the card that opens it goes when the CV of the copy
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
