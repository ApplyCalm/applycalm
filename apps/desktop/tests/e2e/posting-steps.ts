// The posting watch's checks as the form server heard them, for tests that wait on them.
import type { Page } from "playwright-core";
import type { FormRequest } from "../forms/server.ts";
import { STEP_MS } from "./app.ts";

/** The requests in `requests` for the employer's page since `since`, the tab's or the watch's. */
export const employerAsked = (
  requests: readonly FormRequest[],
  since: number,
  by: "tab" | "watch",
) =>
  requests
    .slice(since)
    .filter(
      (request) =>
        request.path === "/employer" && request.agent.includes("Chrome/") === (by === "tab"),
    );

/**
 * Waits until no check of application `id`'s posting runs, as the watch drops a check asked while
 * one does. Once the workspace's own check has reached the form server, a check of the test's that
 * reaches it too ran alone, and has kept its answer by the time it returns.
 */
export async function untilNoCheck(
  page: Page,
  requests: readonly FormRequest[],
  id: string,
  since: number,
): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const heard = () => employerAsked(requests, since, "watch").length;
  const alone = async (): Promise<void> => {
    const before = heard();
    if (before > 0) {
      await page.evaluate((application) => window.applycalm.checkPosting(application), id);
      if (heard() > before) return;
    } else await page.evaluate((application) => window.applycalm.getJob(application), id);
    if (Date.now() > deadline) throw new Error(`A check of application ${id} still runs`);
    await alone();
  };
  await alone();
}
