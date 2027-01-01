import { useTranslation } from "react-i18next";
import {
  CancelWaiting,
  DraftLine,
  FoldedNote,
  InterruptedFile,
  RefusedNote,
} from "./ComposerPictures.tsx";
import { DocumentList } from "./DocumentList.tsx";
import { PictureStrip } from "./PictureStrip.tsx";
import { LockedRow } from "./LockedPdf.tsx";
import { pastRoom } from "./picture-draft.ts";
import type { useDraftFiles } from "./use-draft-files.ts";
import { useOffReason } from "./use-off-reason.ts";

interface DraftFilesProps {
  readonly files: ReturnType<typeof useDraftFiles>;
  /** Other lines stand by the files, so their list leaves room. */
  readonly warning: boolean;
}

/** The files of a draft with what waits on the person, and the lines that say so. */
export function DraftFiles({ files, warning }: DraftFilesProps) {
  const { t } = useTranslation();
  const { draft, draftKey, pictures, documents, remove, takes } = files;
  const past = useOffReason(pastRoom(draft.pictures) ? "room" : undefined, undefined);
  return (
    <>
      <PictureStrip pictures={pictures} onRemove={remove} onPreview={files.onPreview} />
      <DocumentList files={documents} onRemove={remove} compact={warning && pictures.length > 0}>
        {[
          ...draft.interrupted.map(({ key: id, name }) => (
            <InterruptedFile
              key={id}
              {...files.chooser}
              name={name}
              draftKey={draftKey}
              replace={(file) => draft.replace(id, file)}
              remove={() => remove(id)}
            />
          )),
          ...files.locked.map(({ file: { key: id, name }, onUnlock }) => (
            <LockedRow key={id} name={name} onUnlock={onUnlock} remove={() => remove(id)} />
          )),
        ]}
      </DocumentList>
      <DraftLine
        role="alert"
        words={draft.interrupted.length > 0 ? t("composer.off.interrupted") : null}
      />
      <DraftLine role="status" words={files.locked.length > 0 ? t("composer.off.locked") : null} />
      <DraftLine role="alert" words={past ?? null} />
      {files.waiting ? <CancelWaiting draftKey={draftKey} /> : null}
      {takes ? <FoldedNote name={draft.folded} /> : null}
      {takes ? <RefusedNote refused={draft.refused} /> : null}
    </>
  );
}
