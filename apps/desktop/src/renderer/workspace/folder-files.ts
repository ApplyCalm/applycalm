export interface FolderFile {
  readonly file: File;
  readonly path: string;
}

export type FolderSource =
  | { readonly picked: readonly File[] }
  | { readonly directories: readonly FileSystemDirectoryEntry[] };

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

async function readDirectory(directory: FileSystemDirectoryEntry, signal: AbortSignal) {
  const reader = directory.createReader();
  const entries: FileSystemEntry[] = [];
  // Chromium returns a directory in batches. Only an empty batch means the list is complete.
  while (!signal.aborted) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (!batch.length) break;
    entries.push(...batch);
  }
  return entries;
}

export async function listFolder(source: FolderSource, signal: AbortSignal) {
  if ("picked" in source) {
    return folderChoices(
      source.picked.map((file) => ({ file, path: file.webkitRelativePath || file.name })),
    );
  }
  const files: FolderFile[] = [];
  const pending = [...source.directories];
  for (const directory of pending) {
    const entries = await readDirectory(directory, signal);
    for (const entry of entries) {
      signal.throwIfAborted();
      if (isDirectory(entry)) pending.push(entry);
      else if (isFile(entry) && supported.test(entry.name)) {
        const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
        files.push({ file, path: entry.fullPath.slice(1) });
      }
    }
  }
  return folderChoices(files);
}
