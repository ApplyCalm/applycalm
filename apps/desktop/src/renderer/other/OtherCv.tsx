// The changes to a CV of an application of another computer, on the card of the app's own. Only the
// lines that change come from that computer, and the pages of the file as it would go.
import { needsWordCopy } from "@applycalm/core/approved-files";
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { approval } from "@applycalm/core/phone-side/cv-review";
import { revising, sendsAgain } from "@applycalm/core/phone-side/waits";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../i18n.ts";
import { CvChanges } from "../workspace/CvChanges.tsx";
import { CvKeepContext } from "../workspace/cv-keep.ts";
import { type CvChanges as Changes, cvItem } from "./card-items.ts";
import { FilePages } from "./FilePages.tsx";
import { useOtherCvKeep } from "./other-cv-keep.ts";
import type { JobNow } from "./other-now.ts";

interface OtherCvProps {
  readonly job: PhoneJob;
  readonly changes: Changes;
  readonly now: JobNow;
  /** What the other computer is called inside a sentence. */
  readonly computer: string;
}

export function OtherCv({ job, changes, now, computer }: OtherCvProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { application } = job;
  const { open, old, review } = now;
  const keep = useOtherCvKeep({ application, changes, shown: now, open });
  const atWork = revising(job);
  // Then the card over this one says that the agent stopped, and sends the comments again.
  const again = sendsAgain(job);
  const { input } = approval(application, changes, review);
  const late = changes.asked === true && !atWork && !again;
  const sees = changes.pictured === true && !atWork;
  const item: ReturnType<typeof cvItem> = {
    ...cvItem(changes, language),
    ...(atWork ? { revising: true } : {}),
    ...(late ? { unanswered: "later" } : {}),
  };
  return (
    <CvKeepContext value={keep}>
      <CvChanges
        item={item}
        second={again}
        about={
          changes.sections.length === 0 ? undefined : (
            <p className="text-small text-pretty text-ink-muted">
              {sees ? t("other.cv.onlyChangesSee") : t("other.cv.onlyChanges")}
            </p>
          )
        }
        pages={
          sees ? (
            <FilePages
              of={input}
              word={!input.own && needsWordCopy(changes.language)}
              computer={computer}
              off={old}
            />
          ) : null
        }
      />
    </CvKeepContext>
  );
}
