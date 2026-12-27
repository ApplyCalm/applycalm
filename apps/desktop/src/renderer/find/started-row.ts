// What the row of a started job says of its application: the words Applications has for it.
import { withSteps } from "../applications/live-record.ts";
import type { FrameData } from "../frame/frame-data.ts";
import type { Listed } from "../preview/model.ts";

/** The application `id` with what its agent does now, or undefined once the frame has none. */
export function startedRow(
  id: string,
  { workingOn, settled = [], line }: Pick<FrameData, "workingOn" | "settled" | "line">,
): Listed | undefined {
  const application = [...workingOn, ...settled].find((each) => each.id === id);
  return application && withSteps([application], workingOn, line)[0];
}
