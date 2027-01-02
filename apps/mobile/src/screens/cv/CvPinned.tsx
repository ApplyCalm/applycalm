import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useTranslation } from "react-i18next";
import { isolated, joined } from "../../isolated.ts";
import type { CvForm } from "../../jobs/cv-draft.ts";
import type { CvTold } from "../../jobs/open-cv.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { QUIET_MS, type CvNow, useHeld, useLink } from "../../use.ts";
import { Clash } from "../Clash.tsx";
import { isOutdated, OldBanner, OutdatedBanner } from "../Unreached.tsx";
import { whyNoFile } from "./file-words.ts";

const GOOD: readonly CvTold[] = ["saved", "made", "savedMade", "fileAdded"];

function toldWords(t: TFunction, told: CvTold, { cv, draft, file }: CvNow): string {
  if (told === "notRemoved") {
    const own = cv?.file?.name;
    return own === undefined
      ? t("cvs.told.notRemoved")
      : t("cvs.told.notRemovedFile", { file: isolated(own) });
  }
  if (told === "saved") return t("cvs.told.saved");
  if (told === "made") return t("newCv.made");
  if (told === "savedMade") return t("cvs.told.savedMade");
  if (told === "changedSince") {
    return draft === undefined ? t("cvs.told.changedSince") : t("cvs.told.nothingLeft");
  }
  if (told === "fileAdded")
    return t("cvs.file.added", { file: isolated(file?.name ?? cv?.file?.name ?? "") });
  if (told === "fileHeld") return t("cvs.file.held", { file: isolated(file?.name ?? "") });
  if (told === "fileChanged") return t("cvs.file.changed");
  if (told === "notTaken") return t("job.told.notTaken");
  return told === "lost" ? t("job.told.lost") : t("cvs.told.notArrived");
}

/** The names of the parts that both sides changed. */
function clashing(t: TFunction, theirs: Partial<CvForm>): string[] {
  const names: Readonly<Record<keyof CvForm, string>> = {
    name: t("cvs.name"),
    title: t("cvs.titleOf"),
    summary: t("cvs.summary"),
    language: t("cvs.language"),
    template: t("cvs.template"),
    entries: t("cvs.entries"),
    skillOrder: t("cvs.skills"),
  };
  return Object.entries(names).flatMap(([part, name]) =>
    Object.keys(theirs).includes(part) ? [name] : [],
  );
}

/** The computer has another version of the CV, with the way to take that. */
function CvClash({ now: { draft, open } }: Pick<CvPinnedProps, "now">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const names = clashing(t, draft?.theirs ?? {});
  const text =
    names.length === 0
      ? t("cvs.told.changedForm")
      : t("cvs.told.changedBoth", { names: joined(names, language) });
  return <Clash text={text} onTake={open.takeTheirs} />;
}

interface CvPinnedProps {
  readonly now: CvNow;
  /** The form is open, which keeps what the person typed. */
  readonly onForm?: boolean;
}

/** What stays over a CV: that it is old, that a press is on its way, or what became of it. */
export function CvPinned({ now, onForm = false }: CvPinnedProps) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const { cv, draft, trouble, sending, open } = now;
  // The card of the file says how far it is, and why it was not added.
  const presses = sending !== undefined && sending !== "file";
  const slow = useHeld(presses && connection === "open", QUIET_MS);
  const told = whyNoFile(t, now.told) === undefined ? now.told : undefined;
  const lost = told === "lost";
  const saved = told !== undefined && GOOD.includes(told);
  const away = connection === "away";
  // The CV is gone, and what the person typed is all that is left of it.
  if (onForm && now.end === "gone")
    return <Banner icon={CircleAlert} tone="attention" text={t("cvs.told.goneTyped")} />;
  // No press can end before the update, so nothing else is worth a word.
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  // A press the lost connection took with it tells of both, so one banner says so.
  if (closed && lost && away) return <OldBanner away text={t("job.told.lost")} />;
  const chooses = onForm && draft?.clashed === true && sending === undefined;
  const clash = chooses && (told === undefined || told === "changedSince");
  const tooOld = trouble === "updateComputer";
  const notGiven = cv !== undefined && trouble !== undefined && !closed;
  return (
    <>
      {closed && !lost ? (
        <OldBanner away={away} text={onForm ? t("cvs.oldForm") : t("cvs.old")} />
      ) : null}
      {slow && !lost && trouble === undefined ? <Banner text={t("job.sending")} /> : null}
      {notGiven ? (
        <Banner
          icon={tooOld ? MonitorUp : CircleAlert}
          tone="attention"
          text={tooOld ? t("cvs.tooOld") : t("cvs.notGiven")}
        >
          <Button label={t("action.again")} onPress={open.look} />
        </Banner>
      ) : null}
      {clash ? (
        <CvClash now={now} />
      ) : told === undefined ? null : (
        <Banner
          icon={saved ? CircleCheck : CircleAlert}
          tone={saved ? "success" : told === "notTaken" ? "danger" : "attention"}
          text={toldWords(t, told, now)}
          onClose={lost ? undefined : open.heard}
        />
      )}
    </>
  );
}
