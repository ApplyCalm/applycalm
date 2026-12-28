// The phone's own box for picking a file, and the one read of what the person picked.
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import type { Picked } from "../jobs/cv-file.ts";

const KINDS = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

/**
 * Lets the person pick a PDF or Word file, and reads it into memory. An iPhone hands the app a copy,
 * which is deleted before anything is sent. Android names the person's own file, which stays.
 */
export async function pickFile(): Promise<Picked> {
  const picked = await getDocumentAsync({ type: KINDS, copyToCacheDirectory: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (asset === undefined) return "closed";
  const file = new File(asset.uri);
  try {
    if ((asset.size ?? file.size) > CV_FILE_BYTES_MAX) return "tooBig";
    const bytes = await file.bytes();
    return bytes.length > CV_FILE_BYTES_MAX ? "tooBig" : { name: asset.name, bytes };
  } finally {
    if (Platform.OS === "ios") file.delete();
  }
}
