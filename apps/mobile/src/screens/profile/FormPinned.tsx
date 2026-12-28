import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useTranslation } from "react-i18next";
import { joined } from "../../isolated.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import type { FormOf } from "../../profile/forms.ts";
import type { FormTold } from "../../profile/open-form.ts";
import { useLanguage } from "../../theme/look.tsx";
import { type FormNow, QUIET_MS, useHeld, useLink } from "../../use.ts";
import { Clash } from "../Clash.tsx";
import { anewWords, clashing } from "./form-words.ts";
import { isOutdated, OldBanner, OutdatedBanner } from "../Unreached.tsx";

function toldWords(t: TFunction, told: FormTold): string {
  if (told === "changedSince") return t("profile.told.nothingLeft");
  if (told === "notRemoved") return t("profile.told.notRemoved");
  if (told === "notTaken") return t("job.told.notTaken");
  if (told === "sameName") return t("profile.told.sameName");
  return told === "lost" ? t("job.told.lost") : t("profile.told.notArrived");
}

interface PinnedProps {
  readonly of: FormOf;
  readonly now: FormNow;
  /** Adds what was typed as a new row, once the one it was for is gone. */
  readonly onAnew: () => void;
}

/** The row is gone, and what the person typed is all that is left of it. */
function Gone({ of, now: { anew, draft }, onAnew }: PinnedProps) {
  const { t } = useTranslation();
  const jobGone = of.kind === "entry" && draft?.base.owner?.job !== null;
  const text =
    anew !== undefined
      ? t("profile.told.goneAnew")
      : jobGone
        ? t("profile.told.goneJob")
        : t("profile.told.goneTyped");
  return (
    <Banner icon={CircleAlert} tone="attention" text={text}>
      {anew === undefined ? null : <Button label={anewWords(t, of.kind)} onPress={onAnew} />}
    </Banner>
  );
}

/** The computer has another version of what the form is about, with the way to take that. */
function Clashed({ of, now: { draft, open } }: Pick<PinnedProps, "of" | "now">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const names = draft === undefined ? [] : clashing(t, of.kind, draft);
  const text =
    names.length === 0
      ? t("profile.told.changedForm")
      : t("profile.told.changedBoth", { names: joined(names, language) });
  return <Clash text={text} onTake={open.takeTheirs} />;
}

/** Why the computer gave nothing again, over the form from before. */
function NotGiven({ now: { trouble, open } }: Pick<PinnedProps, "now">) {
  const { t } = useTranslation();
  const tooOld = trouble === "updateComputer";
  return (
    <Banner
      icon={tooOld ? MonitorUp : CircleAlert}
      tone="attention"
      text={tooOld ? t("profile.tooOld") : t("profile.notGiven")}
    >
      <Button label={t("action.again")} onPress={open.look} />
    </Banner>
  );
}

/** What stays over a form: that the computer is away, that a press is on its way, what became of it,
 * or the choice between what was typed here and what the computer has. */
export function FormPinned(props: PinnedProps) {
  const { of, now } = props;
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const slow = useHeld(now.sending !== undefined && connection === "open", QUIET_MS);
  const { draft, told, trouble, sending, open, end } = now;
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  if (end === "gone") return <Gone {...props} />;
  const lost = told === "lost";
  const away = connection === "away";
  if (closed && lost && away) return <OldBanner away text={t("job.told.lost")} />;
  const chooses = draft?.clashed === true && sending === undefined;
  const clash = chooses && (told === undefined || told === "changedSince");
  return (
    <>
      {closed && !lost ? <OldBanner away={away} text={t("cvs.oldForm")} /> : null}
      {slow && !lost && trouble === undefined ? <Banner text={t("job.sending")} /> : null}
      {draft !== undefined && trouble !== undefined && !closed ? <NotGiven now={now} /> : null}
      {clash ? (
        <Clashed {...{ of, now }} />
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
