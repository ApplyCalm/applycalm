// The phone's own box for picking a file, and the one read of what the person picked.
import { getDocumentAsync } from "expo-document-picker";
import { File, FileMode } from "expo-file-system";
import { Platform } from "react-native";
import type { PickedFile } from "../jobs/cv-file.ts";
import { fileNameOf, readPicked } from "../jobs/picked.ts";

const KINDS = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

/**
 * Lets the person pick a PDF or Word file, and begins to read it into memory. An iPhone hands the app a
 * copy, which is deleted before anything is sent. Android names the person's own file, which stays.
 * A file with no name of its own is called `otherwise`.
 */
export async function pickFile(otherwise: string): Promise<PickedFile | "closed"> {
  const picked = await getDocumentAsync({ type: KINDS, copyToCacheDirectory: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (asset === undefined) return "closed";
  const file = new File(asset.uri);
  const read = async () => {
    // Opening it holds up everything else, also while Android fetches it from a cloud, so the screen
    // says first that it is being read.
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
    return readPicked({
      size: () => asset.size ?? file.size,
      open: () => {
        const handle = file.open(FileMode.ReadOnly);
        return { readBytes: (length) => handle.readBytes(length), close: () => handle.close() };
      },
      ...(Platform.OS === "ios" ? { drop: () => file.delete() } : {}),
    });
  };
  return { name: fileNameOf(asset.name, otherwise), reading: read() };
}
