// Whether an application settled because its posting closed before the person applied
// (ARCHITECTURE §6.3), which the list, the record and the Workspace each mark.
import type { Listed, Status } from "../preview/model.ts";

const SENT: readonly Status[] = ["applied", "interview", "offer"];

/** The posting closed before the person applied, so the application settled. */
export function closedBeforeApplying(
  application: Pick<Listed, "status" | "postingClosed">,
): boolean {
  return application.postingClosed !== undefined && !SENT.includes(application.status);
}
