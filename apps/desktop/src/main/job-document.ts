import { shownDocument } from "@applycalm/core/attachments";
import type { DocumentAsk } from "../shared/job-pictures.ts";
import { jobCopies } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

export async function jobDocument(
  workspace: Workspace,
  folder: string,
  { application, document, copy }: DocumentAsk,
  copyText: (text: string) => void | Promise<void>,
): Promise<string | null> {
  const read = () => workspace(shownDocument(folder, Number(application), document));
  if (copy === undefined) return read();
  return jobCopies.inTurn(async () => {
    const text = await read();
    if (text !== copy) return null;
    await copyText(text);
    return text;
  });
}
