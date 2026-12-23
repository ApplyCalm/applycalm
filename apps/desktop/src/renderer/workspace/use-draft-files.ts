// The files of a draft as its box shows them and takes them, for the message box and for the
// answer on a question card.
import { waiting } from "./box-draft.ts";
import type { Preview } from "./attachment-preview.ts";
import { draftField } from "./draft-field.ts";
import type { FolderPicker } from "./FolderDialog.tsx";
import { useKept } from "./kept.ts";
import { isLockedFile } from "./locked-pdf.ts";
import { type AttachmentBlock, pastRoom, sizeOf } from "./picture-draft.ts";
import { type PictureDraft, usePictureDraft } from "./use-picture-draft.ts";
import { usePictureIntake } from "./use-picture-intake.ts";

export interface TakesFiles {
  /** Whether the box takes files, or why the application takes none yet. */
  readonly attach?: "on" | AttachmentBlock | undefined;
  readonly picker?: FolderPicker | undefined;
  readonly onPreview?: ((file: Preview) => void) | undefined;
  /** The application whose row in the sidebar hands the box the files dropped on it. */
  readonly dropsOf?: string | undefined;
  /** The most characters the box's words may be. A paste that would pass it becomes a file. */
  readonly max?: number | undefined;
}

/** The draft's files that are no pictures, as the rows of a list. */
function rowsOf(draft: PictureDraft, onPreview: TakesFiles["onPreview"]) {
  return draft.pictures
    .filter((file) => !("address" in file) && !isLockedFile(file))
    .map((file) => {
      const opens = file.kind === "pdf" || file.kind === "txt";
      const row = { id: file.key, name: file.name, size: sizeOf(file) };
      return opens && onPreview ? { ...row, onOpen: () => onPreview(file) } : row;
    });
}

/** The locked PDFs of the draft, each with what asks for its password. */
function lockedOf(draft: PictureDraft, draftKey: string, onPreview: TakesFiles["onPreview"]) {
  return draft.pictures.filter(isLockedFile).map((file) => ({
    file,
    onUnlock: onPreview && (() => onPreview({ file, draft: draftKey })),
  }));
}

/** The files of the draft `draftKey`: what it holds, and how files reach it. */
export function useDraftFiles(
  { attach, dropsOf, picker, onPreview, max }: TakesFiles,
  draftKey: string,
) {
  const block = attach === "on" ? undefined : attach;
  const draft = usePictureDraft(block, draftKey);
  const takes = attach !== undefined;
  const [queued] = useKept(waiting, draftKey);
  const { preparing } = draft;
  const ready = draft.pictures.filter((file) => "address" in file);
  const pictures = preparing ? [...ready, preparing] : ready;
  const documents = rowsOf(draft, onPreview);
  const locked = lockedOf(draft, draftKey, onPreview);
  const rows = documents.length + draft.interrupted.length + locked.length;
  const intake = usePictureIntake(
    draft,
    max,
    takes ? dropsOf : undefined,
    attach === "on" ? picker : undefined,
  );
  return {
    draft,
    draftKey,
    onPreview,
    chooser: {
      onFiles: (picked: readonly File[]) => void draft.add(picked),
      ...(picker && { onFolder: (picked: readonly File[]) => picker.choose({ picked }) }),
      early: block !== undefined,
      onEarly: () => block && draft.refuse({ reason: block }),
    },
    waiting: takes && queued > 0,
    warning:
      takes &&
      (queued > 0 ||
        draft.refused !== undefined ||
        draft.folded !== undefined ||
        draft.interrupted.length > 0 ||
        locked.length > 0 ||
        pastRoom(draft.pictures)),
    pictures,
    documents,
    locked,
    rows,
    attached: (takes && queued > 0) || pictures.length > 0 || rows > 0,
    takes,
    remove: (key: string) => {
      draft.remove(key);
      draftField(draftKey)?.focus();
    },
    over: takes && intake.over,
    drop: takes ? intake.drop : {},
    onPaste: takes ? intake.onPaste : undefined,
    onKeyDown: takes ? intake.onKeyDown : undefined,
  };
}
