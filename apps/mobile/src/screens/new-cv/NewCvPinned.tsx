import CircleAlert from "lucide-react-native/icons/circle-alert";
import Square from "lucide-react-native/icons/square";
import { useTranslation } from "react-i18next";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { type NewCvNow, QUIET_MS, useHeld, useLink } from "../../use.ts";
import { OldBanner } from "../Unreached.tsx";
import { toldWords } from "./new-cv-words.ts";

/** What stays over the page: that the computer can't be reached, or what became of a press. */
export function NewCvPinned({ now }: { readonly now: NewCvNow }) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const { now: at, told, trouble, open, end } = now;
  // Without the import on show the page itself says what is wrong.
  if (at === undefined || end !== undefined) return null;
  const words = toldWords(t, told);
  const away = connection === "away";
  if (closed) {
    const goesOn = at.kind === "reading" ? t("newCv.readingAway") : t("cvs.old");
    const text = at.kind === "review" ? t("newCv.review.away") : goesOn;
    return <OldBanner away={away} text={told === "lost" ? t("newCv.told.lost") : text} />;
  }
  return (
    <>
      {trouble === undefined ? null : (
        <Banner icon={CircleAlert} tone="attention" text={t("newCv.notLoaded")}>
          <Button label={t("action.again")} onPress={open.again} />
        </Banner>
      )}
      {words === undefined ? null : (
        <Banner
          {...(told === "runStopped"
            ? { icon: Square, full: true }
            : { icon: CircleAlert, tone: told === "notTaken" ? "danger" : "attention" })}
          text={words}
          onClose={told === "lost" ? undefined : open.heard}
        />
      )}
    </>
  );
}
