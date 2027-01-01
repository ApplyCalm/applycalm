// Which line stands over a page of the other computer now (phone-side/live/line.ts).
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { endedOf, type Line, lineOf } from "@applycalm/core/phone-side/live/line";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { formReady, wentOut } from "@applycalm/core/phone-side/waits";
import { useEffect } from "react";
import { useHeld } from "../held.ts";

/** A page draws within a second or two, also over a slow connection. */
const LATE_MS = 10_000;

interface Around {
  /** Whether the other computer hears this one now. */
  readonly open: boolean;
  readonly held: boolean;
  readonly job: PhoneJob | undefined;
}

export function useLine(
  page: LivePage,
  shown: PageShown,
  { open, held, job }: Around,
): Line | undefined {
  const { asking, bar, drawn, old, tab } = shown;
  const asks = useHeld(asking !== undefined);
  const late = useHeld(open && (drawn === undefined || old), LATE_MS, tab?.id);
  const line = lineOf({
    ...shown,
    ready: open,
    held,
    asks,
    late,
    ended: endedOf(bar),
    working: typeof job?.turn === "number",
    drawn: drawn !== undefined,
    review: job !== undefined && formReady(job),
    wentOut: wentOut(job, tab?.id),
  });
  // It counts as read once it stood there, as another line can take its place.
  useEffect(() => page.drewLine(line), [page, line]);
  return line;
}
