import { shownDocument } from "@applycalm/core/attachments";
import type { DocumentAsk } from "../shared/job-pictures.ts";
import type { Workspace } from "./workspace.ts";

export async function jobDocument(
  workspace: Workspace,
  folder: string,
  { application, document, copy }: DocumentAsk,
  copyText: (text: string) => void | Promise<void>,
): Promise<string | null> {
  const text = await workspace(shownDocument(folder, Number(application), document));
  if (copy === undefined) return text;
  // The document may have changed or disappeared since the person opened it.
  if (text !== copy) return null;
  await copyText(text);
  return text;
}
