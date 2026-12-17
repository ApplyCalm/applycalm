import type { DraftPicture } from "./picture-draft.ts";

export interface FolderFile {
  readonly file: File;
  readonly path: string;
}

export interface FolderSource {
  readonly picked: readonly File[];
  readonly directories?: readonly FileSystemDirectoryEntry[];
}

type AttachmentDialog = FolderSource | DraftPicture | undefined;

// A native chooser may finish after a drop or a preview has opened another dialog.
export function attachmentDialog(current: AttachmentDialog, next: AttachmentDialog) {
  return next === undefined ? undefined : (current ?? next);
}

// Filter names without reading contents. The regular attachment checks verify the bytes on selection.
const supported = /\.(?:jpe?g|png|webp|gif|hei[cf]|pdf|docx)$/iu;

export function folderChoices(files: readonly FolderFile[]) {
  return files
    .filter(({ file }) => supported.test(file.name))
    .toSorted((a, b) => a.path.localeCompare(b.path));
}

// Chromium exposes the entry flags even when the interface constructors are absent.
export function isDirectory(entry: FileSystemEntry): entry is FileSystemDirectoryEntry {
  return entry.isDirectory;
}

function isFile(entry: FileSystemEntry): entry is FileSystemFileEntry {
  return entry.isFile;
}

async function* readDirectory(directory: FileSystemDirectoryEntry, signal: AbortSignal) {
  const reader = directory.createReader();
  // Chromium returns a directory in batches. Only an empty batch means the list is complete.
  while (!signal.aborted) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (!batch.length) return;
    yield batch;
  }
}

async function listed(entry: FileSystemFileEntry): Promise<FolderFile | undefined> {
  try {
    const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
    return { file, path: entry.fullPath.slice(1) };
  } catch (error) {
    // A file can disappear after Chromium listed its name. Keep its siblings and warn once.
    if (error instanceof DOMException) return undefined;
    throw error;
  }
}

export async function listFolder(source: FolderSource, signal: AbortSignal) {
  signal.throwIfAborted();
  const files = source.picked.map((file) => ({ file, path: file.webkitRelativePath || file.name }));
  const pending = [...(source.directories ?? [])];
  let incomplete = false;
  for (const directory of pending) {
    signal.throwIfAborted();
    try {
      for await (const entries of readDirectory(directory, signal)) {
        signal.throwIfAborted();
        pending.push(...entries.filter(isDirectory));
        const matching = entries.filter(isFile).filter((entry) => supported.test(entry.name));
        const batch = await Promise.all(matching.map(listed));
        incomplete ||= batch.includes(undefined);
        files.push(...batch.filter((file) => file !== undefined));
      }
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      signal.throwIfAborted();
      incomplete = true;
    }
  }
  signal.throwIfAborted();
  return { files: folderChoices(files), incomplete };
}
