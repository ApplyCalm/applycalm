import { useTranslation } from "react-i18next";
import {
  CancelWaiting,
  DraftFilesNote,
  FoldedNote,
  InterruptedFile,
  PictureStrip,
  RefusedNote,
} from "./ComposerPictures.tsx";
import { DocumentList } from "./DocumentList.tsx";
import { LockedRow } from "./LockedPdf.tsx";
import { pastRoom } from "./picture-draft.ts";
import type { useDraftFiles } from "./use-draft-files.ts";
import { useOffReason } from "./use-off-reason.ts";

interface DraftFilesProps {
  readonly files: ReturnType<typeof useDraftFiles>;
  /** Other lines stand by the files, so their list leaves room. */
  readonly warning: boolean;
  /** The id of the line that says how long the draft lasts, for a field it describes. */
  readonly note: string;
}

/** The files of a draft with what waits on the person, and the lines that say so. */
export function DraftFiles({ files, warning, note }: DraftFilesProps) {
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
      <p
        role="alert"
        className={draft.interrupted.length > 0 ? "text-small text-danger" : "sr-only"}
      >
        {draft.interrupted.length > 0 ? t("composer.off.interrupted") : null}
      </p>
      <p
        role="status"
        className={files.locked.length > 0 ? "text-small text-ink-muted" : "sr-only"}
      >
        {files.locked.length > 0 ? t("composer.off.locked") : null}
      </p>
      <p role="alert" className={past === undefined ? "sr-only" : "text-small text-danger"}>
        {past}
      </p>
      <DraftFilesNote id={note} attached={files.attached} />
      {files.waiting ? <CancelWaiting draftKey={draftKey} /> : null}
      {takes ? <FoldedNote name={draft.folded} /> : null}
      {takes ? <RefusedNote refused={draft.refused} /> : null}
    </>
  );
}
