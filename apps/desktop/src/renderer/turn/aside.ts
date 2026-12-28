// Whether an application that is not on the page still waits with a question, as the person put it
// aside for later or at rest.
import { useFrameData } from "../frame/frame-data.ts";
import { kindOf } from "../frame/waiting-now.ts";
import { useWaitingNow } from "../frame/use-waiting-now.ts";
import type { Listed } from "../preview/model.ts";

/** Whether `application` waits with a question in `lists`, and not among those on the page. */
export function isAside(
  application: string,
  onPage: readonly Pick<Listed, "id">[],
  lists: readonly Pick<Listed, "id" | "waiting">[],
): boolean {
  if (onPage.some(({ id }) => id === application)) return false;
  const waiting = lists.find(({ id }) => id === application)?.waiting;
  return waiting !== undefined && kindOf({ waiting }) === "questions";
}

export function useAside(): (application: string) => boolean {
  const { workingOn, settled = [] } = useFrameData();
  const onPage = useWaitingNow() ?? [];
  return (application) => isAside(application, onPage, [...workingOn, ...settled]);
}
