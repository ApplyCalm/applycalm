// The sidebar's Working on from the workspace's own applications (DESIGN.md, The frame).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { kinOf, listedOf, settledIn } from "../applications/live-record.ts";
import { useLanguage } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { applicationOf } from "../workspace/live-job.ts";
import type { FrameData } from "./frame-data.ts";
import { unreadJobs } from "./line-rows.ts";
import { workingOnRows } from "./working-on.ts";

type Words = Parameters<typeof applicationOf>[1];

/** Each application of Working on as the Workspace draws it, so its row says what it waits on. */
type Working = Pick<
  FrameData,
  "workingOn" | "settled" | "now" | "threads" | "searches" | "line" | "unread"
>;

/** The line, or nothing when it can't be read, so the applications still show. */
async function readLine(): Promise<Pick<Working, "line">> {
  try {
    return { line: await window.applycalm.getLine() };
  } catch (error) {
    console.error(error);
    return {};
  }
}

async function readWorkingOn(words: Words): Promise<Working> {
  const [rows, threads, searches, line] = await Promise.all([
    window.applycalm.listApplications(),
    window.applycalm.listThreadStates(),
    window.applycalm.listSearches(),
    readLine(),
  ]);
  const { working, settled } = workingOnRows(rows, settledIn(threads));
  const views = await Promise.all(
    working.map(async (row) => {
      try {
        return await window.applycalm.getJob(row.id);
      } catch (error) {
        // A missing CV can hide the exact next step. The saved status still tells who needs to act.
        console.error(error);
        const saved = listedOf(row, words.newApplication);
        if (saved.status === "needsYou" || saved.status === "ready")
          return { ...saved, waiting: "savedStatus" as const };
        return saved;
      }
    }),
  );
  const now = new Date();
  const kin = new Map(working.map((row) => [row.id, kinOf(row)]));
  const workingOn = views.map((view) =>
    "application" in view
      ? { ...applicationOf(view, words, now), ...kin.get(view.application.id) }
      : view,
  );
  // A settled row says no next step, so it needs only what the list holds.
  return {
    workingOn,
    settled: settled.map((row) => listedOf(row, words.newApplication)),
    now,
    threads,
    searches,
    ...line,
    unread: unreadJobs(rows, threads),
  };
}

/**
 * The frame's Working on, read again at each new address and whenever the main process says an
 * application or a job search changed. A failed job read leaves the rest of the list intact.
 */
export function useWorkingOn(): Working {
  const { t } = useTranslation();
  const language = useLanguage();
  const [read, setRead] = useState<Working>(() => ({
    workingOn: [],
    now: new Date(),
  }));
  useEffect(() => {
    const words = { newApplication: t("start.newApplication"), language };
    const reads = latestReads(setRead);
    const reload = () => void reads.read(() => readWorkingOn(words));
    reload();
    addEventListener("hashchange", reload);
    const stop = window.applycalm.onJobChanged(reload);
    const stopSearches = window.applycalm.onSearchesChanged(reload);
    return () => {
      reads.stop();
      removeEventListener("hashchange", reload);
      stop();
      stopSearches();
    };
  }, [t, language]);
  useEffect(() => {
    const dates = read.threads?.flatMap(({ snoozedUntil }) => {
      const until = snoozedUntil ? Date.parse(snoozedUntil) : 0;
      return until > read.now.getTime() ? [until] : [];
    });
    if (!dates?.length) return undefined;
    const delay = Math.min(...dates) - Date.now();
    const timer = setTimeout(
      () => {
        setRead((last) => ({ ...last, now: new Date() }));
      },
      Math.min(delay, 86400000),
    );
    return () => clearTimeout(timer);
  }, [read]);
  return read;
}
