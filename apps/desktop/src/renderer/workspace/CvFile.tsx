import { FileText, FolderOpen } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, PAGE_ICON } from "@applycalm/ui";
import { whoseWord } from "../cv-file.ts";
import { SentFilePick } from "../cvs/SentFilePick.tsx";
import { isolated } from "../format.ts";
import type { NamedCvFile } from "../preview/cv-model.ts";
import type { FeedItem } from "../preview/model.ts";
import { useCardActions } from "./card-actions.ts";
import { type CvKeep, cvWaits } from "./cv-keep.ts";

interface CvFileProps {
  readonly original: NonNullable<Extract<FeedItem, { kind: "cv" }>["original"]>;
  /** The agent proposed no change to the CV. */
  readonly unchanged: boolean;
  readonly live: CvKeep;
}

/** The file this employer gets, on the card of a CV the person approved. */
export function ApprovedFile({ name, whose }: NamedCvFile) {
  const { t } = useTranslation();
  return (
    <p className="flex gap-2 text-body">
      <Icon icon={FileText} className={`mt-1 ${PAGE_ICON.pink}`} />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="text-small text-ink-muted">{t("cv.file")}</span>
        <span className="min-w-0 font-medium wrap-anywhere">
          {t("sentFile.named", { whose: whoseWord(t, whose), file: isolated(name) })}
        </span>
      </span>
    </p>
  );
}

/** Shows the person's own file of the CV `cv` in its folder. */
function ShowFile({ cv }: { readonly cv: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const show = async () => {
    setFailed(false);
    try {
      await window.applycalm.showCvOwnFile(cv);
    } catch (error) {
      // The person sees that nothing was shown. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("sentFile.showFailed")}
        </p>
      ) : null}
      <Button
        kind="plain"
        size="small"
        icon={FolderOpen}
        className="-ms-2 self-start"
        onClick={() => void show()}
      >
        {t("sentFile.show")}
      </Button>
    </>
  );
}

/** Which file this employer gets: the person's own, or the one ApplyCalm makes of the CV on the card. */
export function CvFile({ original, unchanged, live }: CvFileProps) {
  const { t } = useTranslation();
  const id = useId();
  // Of a CV on another computer only the lines that change show, so there is none above.
  const isThere = useCardActions()?.there !== undefined;
  const asItIs = isThere ? t("other.cv.madeUnchanged") : t("cv.fileMadeUnchanged");
  const made = isThere ? t("other.cv.made") : t("cv.fileMade");
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-body font-medium">
        {t("cv.file")}
      </h3>
      <SentFilePick
        file={original}
        own={live.own}
        choose={live.sendOwn}
        label={t("cv.file")}
        madeNote={unchanged ? asItIs : made}
        disabled={cvWaits(live)}
      />
      <p className="text-small text-pretty text-ink-muted">
        {unchanged ? t("cv.fileHintUnchanged") : t("cv.fileHint")}
      </p>
      {original.cv === undefined ? null : <ShowFile cv={original.cv} />}
    </section>
  );
}
