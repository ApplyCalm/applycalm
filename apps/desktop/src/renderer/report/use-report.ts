// The report in the open dialog: its details, what the app read in it, and how each press went.
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProblemCheck, ProblemOpened, ProblemReport } from "../../shared/problem-report.ts";
import { latestReads } from "../latest.ts";
import { HOLD_MS } from "../workspace/more-menu.ts";
import { NO_REPORT, reportOf, type ReportDraft, tellsMore } from "./draft.ts";
import type { Reporting } from "./report-context.ts";

/** What the last press came to. */
export type Outcome = ProblemOpened | "untitled" | "readFirst" | "copied" | "notCopied" | "failed";

/** A pause in the typing after which the text is read again. */
const CHECK_MS = 300;

/** The details as the app knows them now, undefined until it answers. */
function useDetails() {
  const [details, setDetails] = useState<string>();
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    let left = false;
    const answered = (text: string, failed: boolean) => {
      if (left) return;
      setDetails(text);
      setUnread(failed);
    };
    window.applycalm.getProblemDetails().then(
      (text) => answered(text, false),
      () => answered("", true),
    );
    return () => {
      left = true;
    };
  }, []);
  return { details, unread };
}

/** What the app says of the report: of the text as it stood, while a newer one is read. */
function useCheck(report: ProblemReport, failed: () => void) {
  const of = `${report.title}\n${report.body}`;
  const [read, setRead] = useState<{ readonly of: string; readonly check: ProblemCheck }>();
  const [reads] = useState(() => latestReads(setRead));
  const ask = async (text: string): Promise<ProblemCheck> => {
    const asked = window.applycalm.checkProblem(report);
    await reads.read(async () => ({ of: text, check: await asked }));
    return asked;
  };
  const askAgain = useEffectEvent((text: string) => {
    ask(text).catch(failed);
  });
  useEffect(() => {
    const timer = setTimeout(() => askAgain(of), CHECK_MS);
    return () => clearTimeout(timer);
  }, [of]);
  return { said: read?.check, now: () => (read?.of === of ? read.check : ask(of)) };
}

/** Tells a press whether the person changed, cleared or closed the report since it began. */
function changeWatch() {
  let changes = 0;
  return {
    changed: () => {
      changes += 1;
    },
    watch: () => {
      const began = changes;
      return () => changes !== began;
    },
  };
}

export function useReport({ kept }: Reporting) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(kept.get);
  const { details, unread } = useDetails();
  const [outcome, setOutcome] = useState<Outcome>();
  const [busy, setBusy] = useState(false);
  const [{ changed, watch }] = useState(changeWatch);
  useEffect(() => changed, [changed]);
  const headings = {
    happened: t("report.happened"),
    expected: t("report.expected"),
    details: t("report.details"),
  };
  const report = reportOf({ ...draft, details: draft.details ?? details }, headings);
  const { said, now } = useCheck(report, () => setOutcome("failed"));
  const write = (next: ReportDraft) => {
    changed();
    kept.set(next);
    setDraft(next);
    setOutcome(undefined);
  };
  const pressed = async (press: (takenBack: () => boolean) => Promise<Outcome | undefined>) => {
    const takenBack = watch();
    setBusy(true);
    try {
      const came = await press(takenBack);
      if (!takenBack()) setOutcome(came);
    } catch {
      if (!takenBack()) setOutcome("failed");
    } finally {
      setBusy(false);
    }
  };
  return {
    draft,
    details,
    unread,
    outcome,
    said,
    ready: !busy && details !== undefined,
    change: (part: Partial<ReportDraft>) => write({ ...draft, ...part }),
    clear: () => write(NO_REPORT),
    /** Opens GitHub once the person could read what the app says of this very text. */
    open: () =>
      pressed(async (takenBack) => {
        if (report.title === "") return "untitled";
        const check = await now();
        if (takenBack()) return undefined;
        if (tellsMore(check, said)) {
          // The second press of a double click must not pass a warning nobody had time to read.
          setOutcome("readFirst");
          await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
          return "readFirst";
        }
        return window.applycalm.openProblem(report);
      }),
    copy: () =>
      pressed(async () => ((await window.applycalm.copyProblem(report)) ? "copied" : "notCopied")),
  };
}

export type OpenReport = ReturnType<typeof useReport>;
