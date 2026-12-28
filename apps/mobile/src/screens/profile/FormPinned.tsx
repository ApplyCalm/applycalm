import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useTranslation } from "react-i18next";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import type { FormTold } from "../../profile/open-form.ts";
import { type FormNow, QUIET_MS, useHeld, useLink } from "../../use.ts";
import { Clash } from "../Clash.tsx";
import { isOutdated, OldBanner, OutdatedBanner } from "../Unreached.tsx";

function toldWords(t: TFunction, told: FormTold): string {
  if (told === "changedSince") return t("profile.told.nothingLeft");
  if (told === "notRemoved") return t("profile.told.notRemoved");
  if (told === "notTaken") return t("job.told.notTaken");
  return told === "lost" ? t("job.told.lost") : t("profile.told.notArrived");
}

/** What stays over a form: that the computer is away, that a press is on its way, what became of it,
 * or the choice between what was typed here and what the computer has. */
export function FormPinned({ now }: { readonly now: FormNow }) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const slow = useHeld(now.sending !== undefined && connection === "open", QUIET_MS);
  const { draft, told, trouble, sending, open, end } = now;
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  // The row is gone, and what the person typed is all that is left of it.
  if (end === "gone")
    return <Banner icon={CircleAlert} tone="attention" text={t("profile.told.goneTyped")} />;
  const lost = told === "lost";
  const away = connection === "away";
  if (closed && lost && away) return <OldBanner away text={t("job.told.lost")} />;
  const chooses = draft?.clashed === true && sending === undefined;
  const clash = chooses && (told === undefined || told === "changedSince");
  const both = draft !== undefined && Object.keys(draft.theirs).length > 0;
  return (
    <>
      {closed && !lost ? <OldBanner away={away} text={t("cvs.oldForm")} /> : null}
      {slow && !lost && trouble === undefined ? <Banner text={t("job.sending")} /> : null}
      {draft !== undefined && trouble !== undefined && !closed ? (
        <Banner icon={CircleAlert} tone="attention" text={t("profile.notGiven")}>
          <Button label={t("action.again")} onPress={open.look} />
        </Banner>
      ) : null}
      {clash ? (
        <Clash
          text={both ? t("profile.told.changedBoth") : t("profile.told.changedForm")}
          onTake={open.takeTheirs}
        />
      ) : told === undefined ? null : (
        <Banner
          icon={CircleAlert}
          tone={told === "notTaken" ? "danger" : "attention"}
          text={toldWords(t, told)}
          onClose={lost ? undefined : open.heard}
        />
      )}
    </>
  );
}
