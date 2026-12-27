import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import type { CvTold } from "../../jobs/open-cv.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { QUIET_MS, type CvNow, useHeld, useLink } from "../../use.ts";
import { OldBanner } from "../Unreached.tsx";

function toldWords(t: TFunction, told: CvTold, onForm: boolean): string {
  if (told === "saved") return t("cvs.told.saved");
  if (told === "changedSince")
    return onForm ? t("cvs.told.changedForm") : t("cvs.told.changedSince");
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
  const { cv, told, trouble, open } = now;
  const lost = told === "lost";
  const away = connection === "away";
  // A press the lost connection took with it tells of both, so one banner says so.
  if (closed && lost && away) return <OldBanner away text={t("job.told.lost")} />;
  const notGiven = cv !== undefined && trouble !== undefined && !closed;
  return (
    <>
      {closed && !lost ? (
        <OldBanner away={away} text={onForm ? t("cvs.oldForm") : t("job.old")} />
      ) : null}
      {slow && !lost ? <Banner text={t("job.sending")} /> : null}
      {notGiven ? (
        <Banner icon={CircleAlert} tone="attention" text={t("cvs.notGiven")}>
          <Button label={t("action.again")} onPress={open.look} />
        </Banner>
      ) : null}
      {told === undefined ? null : (
        <Banner
          icon={told === "saved" ? CircleCheck : CircleAlert}
          tone={told === "saved" ? "success" : told === "notTaken" ? "danger" : "attention"}
          text={toldWords(t, told, onForm)}
          onClose={lost ? undefined : open.heard}
        />
      )}
    </>
  );
}
