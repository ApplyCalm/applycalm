import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import { isolated } from "../../isolated.ts";
import type { CvTold } from "../../jobs/open-cv.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { QUIET_MS, type CvNow, useHeld, useLink } from "../../use.ts";
import { Clash } from "../Clash.tsx";
import { isOutdated, OldBanner, OutdatedBanner } from "../Unreached.tsx";

function toldWords(t: TFunction, told: CvTold, { cv, draft }: CvNow): string {
  if (told === "notRemoved") {
    const file = cv?.file?.name;
    return file === undefined
      ? t("cvs.told.notRemoved")
      : t("cvs.told.notRemovedFile", { file: isolated(file) });
  }
  if (told === "saved") return t("cvs.told.saved");
  if (told === "savedMade") return t("cvs.told.savedMade");
  if (told === "changedSince") {
    return draft === undefined ? t("cvs.told.changedSince") : t("cvs.told.nothingLeft");
  }
  if (told === "notTaken") return t("job.told.notTaken");
  return told === "lost" ? t("job.told.lost") : t("cvs.told.notArrived");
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
  const slow = useHeld(now.sending !== undefined && connection === "open", QUIET_MS);
  const { cv, draft, told, trouble, sending, open } = now;
  const lost = told === "lost";
  const saved = told === "saved" || told === "savedMade";
  const away = connection === "away";
  // No press can end before the update, so nothing else is worth a word.
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  // A press the lost connection took with it tells of both, so one banner says so.
  if (closed && lost && away) return <OldBanner away text={t("job.told.lost")} />;
  const chooses = onForm && draft?.clashed === true && sending === undefined;
  const clash = chooses && (told === undefined || told === "changedSince");
  const both = draft !== undefined && Object.keys(draft.theirs).length > 0;
  const notGiven = cv !== undefined && trouble !== undefined && !closed;
  return (
    <>
      {closed && !lost ? (
        <OldBanner away={away} text={onForm ? t("cvs.oldForm") : t("cvs.old")} />
      ) : null}
      {slow && !lost && trouble === undefined ? <Banner text={t("job.sending")} /> : null}
      {notGiven ? (
        <Banner icon={CircleAlert} tone="attention" text={t("cvs.notGiven")}>
          <Button label={t("action.again")} onPress={open.look} />
        </Banner>
      ) : null}
      {clash ? (
        <Clash
          text={both ? t("cvs.told.changedBoth") : t("cvs.told.changedForm")}
          onTake={open.takeTheirs}
        />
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
