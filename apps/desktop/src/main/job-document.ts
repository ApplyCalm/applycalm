import { shownDocument } from "@applycalm/core/attachments";
import type { DocumentAsk } from "../shared/job-pictures.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import type { Workspace } from "./workspace.ts";

// All applications share one clipboard. A slow read must not overwrite a later choice.
const copies = oneAtATime();

export async function jobDocument(
  workspace: Workspace,
  folder: string,
  { application, document, copy }: DocumentAsk,
  copyText: (text: string) => void | Promise<void>,
): Promise<string | null> {
  const read = () => workspace(shownDocument(folder, Number(application), document));
  if (copy === undefined) return read();
  return copies.inTurn(async () => {
    const text = await read();
    if (text !== copy) return null;
    await copyText(text);
    return text;
  });
}
