import { Icon } from "@applycalm/ui";
import { FileQuestionMark } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ShownFiles } from "../../shared/job-message.ts";
import { DocumentList } from "./DocumentList.tsx";
import { FeedPictures } from "./FeedPictures.tsx";

interface SentFilesProps extends Partial<ShownFiles> {
  /** The files stand in a card, as those of an answer do. */
  readonly inCard?: boolean;
}

/** The files that went with a message or an answer, with those this build can only name. */
export function SentFiles(props: SentFilesProps) {
  const { pictures = [], documents = [], otherFiles, inCard = false } = props;
  const { t } = useTranslation();
  return (
    <>
      <FeedPictures pictures={pictures} inCard={inCard} />
      <DocumentList files={documents} />
      {otherFiles?.length ? (
        <div className="flex w-80 max-w-full flex-col gap-1 px-3 text-small">
          <ul aria-label={t("feed.otherFiles")} className="flex flex-col gap-2">
            {otherFiles.map(({ id, name }) => (
              <li key={id} className="flex min-w-0 items-start gap-2">
                <Icon icon={FileQuestionMark} className="text-ink-muted" />
                <bdi
                  dir="auto"
                  className="min-w-0 flex-1 wrap-anywhere [text-align:-webkit-match-parent]"
                >
                  {name}
                </bdi>
              </li>
            ))}
          </ul>
          <p className="text-ink-muted">{t("feed.otherFilesNote")}</p>
        </div>
      ) : null}
    </>
  );
}
