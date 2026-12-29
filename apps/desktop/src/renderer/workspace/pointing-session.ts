// One pointing at the page's fields, from the press that asks for it to its end. The main process
// takes the page's mouse and keys meanwhile, so whatever way it ends here, it ends there too.
import type { PointedField } from "@applycalm/core/message-fields";
import type { PageAskToPoint, PagePointEvent, PointCalls } from "../../shared/page-point.ts";

/** What becomes of a pointing. */
export interface PointingHears {
  /** The main process points, or it does not, as the page is not the application's form. */
  readonly answered: (began: boolean) => void;
  readonly over: (field: PointedField | undefined) => void;
  readonly picked: (field: PointedField) => void;
  readonly ended: (why: Extract<PagePointEvent, { kind: "ended" }>["why"]) => void;
  readonly trouble: () => void;
}

let sessions = 0;

/** The next pointing at the form of `application`, outlined in `colour`. */
export function newAsk(application: string, colour: string): PageAskToPoint {
  sessions += 1;
  return { application, session: sessions, colour };
}

/**
 * Asks the main process to point as `ask` says, and tells `hears` what becomes of it, until the
 * way to end it, which this returns, is called. Nothing that comes after is told, and nothing of
 * another pointing ever is.
 */
export function startsPointing(
  calls: Pick<PointCalls, "pointAtPage" | "stopPointing" | "onPagePoint">,
  ask: PageAskToPoint,
  hears: PointingHears,
): () => void {
  let over = false;
  const { application, session } = ask;
  const deaf = calls.onPagePoint((event) => {
    if (over || event.application !== application || event.session !== session) return;
    if (event.kind === "over") hears.over(event.field);
    else if (event.kind === "picked") hears.picked(event.field);
    else hears.ended(event.why);
  });
  calls.pointAtPage(ask).then(
    (began) => (over ? undefined : hears.answered(began)),
    (error: unknown) => {
      if (over) console.error(error);
      else hears.trouble();
    },
  );
  return () => {
    over = true;
    deaf();
    calls.stopPointing({ application, session }).catch(hears.trouble);
  };
}
