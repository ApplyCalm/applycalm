// The phone's own box for picking a file, and the one read of what the person picked.
import { randomUUID } from "expo-crypto";
import { type DocumentPickerAsset, getDocumentAsync } from "expo-document-picker";
import { File, FileMode, Paths } from "expo-file-system";
import { Platform } from "react-native";
import type { PickedFile } from "../jobs/cv-file.ts";
import { clearPicked, COPY_PREFIX, fileNameOf, readPicked } from "../jobs/picked.ts";

const KINDS = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export function clearPickedCopies(): void {
  if (Platform.OS === "android")
    clearPicked(() => Paths.cache.list().filter((entry) => entry instanceof File));
}

/** Reads the app's own copy of `asset`. An iPhone made one already. Android gives an address alone, and
 * what is there can be a stream, which can't be opened, or still in a cloud, which opening would wait
 * for with the whole app. A copy is made beside all else. */
function readCopy({ uri, size }: DocumentPickerAsset): PickedFile["reading"] {
  const given = new File(uri);
  const copied =
    Platform.OS === "ios" ? given : new File(Paths.cache, `${COPY_PREFIX}${randomUUID()}`);
  return readPicked({
    size,
    ...(copied === given ? {} : { copy: () => given.copy(copied) }),
    open: () => {
      const handle = copied.open(FileMode.ReadOnly);
      return { readBytes: (length) => handle.readBytes(length), close: () => handle.close() };
    },
    drop: () => {
      if (copied.exists) copied.delete();
    },
  });
}

/**
 * Lets the person pick a PDF or Word file, and begins to read it into memory. The app has a copy of it
 * for the read and tries to delete it before sending. The person's own file stays as it is.
 * A file with no name of its own is called `otherwise`.
 */
export async function pickFile(otherwise: string): Promise<PickedFile | "closed"> {
  const picked = await getDocumentAsync({ type: KINDS, copyToCacheDirectory: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (asset === undefined) return "closed";
  return { name: fileNameOf(asset.name, otherwise), reading: readCopy(asset) };
}
