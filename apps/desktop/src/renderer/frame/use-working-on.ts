// The sidebar's Working on from the workspace's own applications (DESIGN.md, The frame).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { workingReads, type Working } from "./working-reads.ts";

/** The line, or nothing when it can't be read, so the applications still show. */
async function readLine(): Promise<Pick<Working, "line">> {
  try {
    return { line: await window.applycalm.getLine() };
  } catch (error) {
    console.error(error);
    return {};
  }
}

async function readLists() {
  const [rows, threads, searches, line] = await Promise.all([
    window.applycalm.listApplications(),
    window.applycalm.listThreadStates(),
    window.applycalm.listSearches(),
    readLine(),
  ]);
  return { rows, threads, searches, ...line };
}

/**
 * The frame's Working on, read again at each new address and whenever the main process says an
 * application or a job search changed. A failed job read leaves the rest of the list intact.
 */
export function useWorkingOn(): Working {
  const { t } = useTranslation();
  const untitled = t("start.newApplication");
  const [read, setRead] = useState<Working>(() => ({
    workingOn: [],
    now: new Date(),
  }));
  useEffect(() => {
    const reads = workingReads(untitled, window.applycalm.getJob, setRead);
    const reload = () => void reads.read(readLists());
    reload();
    addEventListener("hashchange", reload);
    const stop = window.applycalm.onJobChanged((id) => void reads.read(readLists(), { job: id }));
    const stopSearches = window.applycalm.onSearchesChanged(
      () => void reads.read(readLists(), "searches"),
    );
    return () => {
      reads.stop();
      removeEventListener("hashchange", reload);
      stop();
      stopSearches();
    };
  }, [untitled]);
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
