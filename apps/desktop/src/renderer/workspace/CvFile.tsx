import { FolderOpen } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { SentFilePick } from "../cvs/SentFilePick.tsx";
import type { FeedItem } from "../preview/model.ts";
import type { CvKeep } from "./cv-keep.ts";

interface CvFileProps {
  readonly original: NonNullable<Extract<FeedItem, { kind: "cv" }>["original"]>;
  /** The agent proposed no change to the CV. */
  readonly unchanged: boolean;
  readonly live: CvKeep;
}

/** Which file this employer gets: the person's own, or ApplyCalm's PDF of the CV on the card. */
export function CvFile({ original, unchanged, live }: CvFileProps) {
  const { t } = useTranslation();
  const id = useId();
  const [failed, setFailed] = useState(false);
  const show = async () => {
    setFailed(false);
    try {
      await window.applycalm.showCvOwnFile(original.cv);
    } catch (error) {
      // The person sees that nothing was shown. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
    }
  };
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
        madeNote={t("cv.fileMade")}
        disabled={live.saving}
      />
      <p className="text-small text-pretty text-ink-muted">
        {unchanged ? t("cv.fileHintUnchanged") : t("cv.fileHint")}
      </p>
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
    </section>
  );
}
