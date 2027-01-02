import CircleAlert from "lucide-react-native/icons/circle-alert";
import Square from "lucide-react-native/icons/square";
import { useTranslation } from "react-i18next";
import { joined } from "../../isolated.ts";
import { fieldsIn, type NewCvDraft } from "../../jobs/new-cv-draft.ts";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { type NewCvNow, QUIET_MS, useHeld, useLink } from "../../use.ts";
import { Clash } from "../Clash.tsx";
import { OldBanner } from "../Unreached.tsx";
import { toldWords } from "./new-cv-words.ts";
import { changedNames } from "./review-words.ts";

interface BothChangedProps {
  readonly draft: NewCvDraft;
  readonly onTake: () => void;
}

/** Names what was changed here and on the computer, with the way to take the computer's. */
function BothChanged({ draft, onTake }: BothChangedProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const values = fieldsIn(draft);
  const names = changedNames(t, draft, (name) => values[name] ?? "", draft.theirs);
  const text = t("newCv.told.changedBoth", { names: joined(names, language) });
  return <Clash text={text} onTake={onTake} />;
}

/** What stays over the page: that the computer can't be reached, or what became of a press. */
export function NewCvPinned({ now }: { readonly now: NewCvNow }) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const { now: at, told, trouble, open, end, draft, sending } = now;
  // Without the import on show the page itself says what is wrong.
  if (at === undefined || end !== undefined) return null;
  const words = toldWords(t, told);
  const away = connection === "away";
  if (closed) {
    const goesOn = at.kind === "reading" ? t("newCv.readingAway") : t("cvs.old");
    const text = at.kind === "review" ? t("newCv.review.away") : goesOn;
    return <OldBanner away={away} text={told === "lost" ? t("newCv.told.lost") : text} />;
  }
  const clashes = draft !== undefined && Object.keys(draft.theirs).length > 0;
  const chooses = clashes && sending === undefined && draft.base.saving !== true;
  const both = chooses && (told === undefined || told === "changedSince");
  return (
    <>
      {trouble === undefined ? null : (
        <Banner icon={CircleAlert} tone="attention" text={t("newCv.notLoaded")}>
          <Button label={t("action.again")} onPress={open.again} />
        </Banner>
      )}
      {both ? (
        <BothChanged draft={draft} onTake={open.takeTheirs} />
      ) : words === undefined ? null : (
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
