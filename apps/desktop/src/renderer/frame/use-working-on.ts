// The sidebar's Working on from the workspace's own applications (DESIGN.md, The frame).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import type { Application } from "../preview/model.ts";
import { applicationOf } from "../workspace/live-job.ts";
import type { FrameData } from "./frame-data.ts";
import { workingOnIds } from "./working-on.ts";

type Words = Parameters<typeof applicationOf>[1];

/** Each application of Working on as the Workspace draws it, so its row says what it waits on. */
type Working = Pick<FrameData, "workingOn" | "now" | "threads">;

async function readWorkingOn(words: Words): Promise<Working> {
  const [rows, threads] = await Promise.all([
    window.applycalm.listApplications(),
    window.applycalm.listThreadStates(),
  ]);
  const ids = workingOnIds(rows);
  const views = await Promise.all(ids.map((id) => window.applycalm.getJob(id)));
  const now = new Date();
  const workingOn: Application[] = views.map((view) => applicationOf(view, words, now));
  return { workingOn, now, threads };
}

/**
 * The frame's Working on, read again at each new address and whenever the main process says an
 * application changed. A failed read rises to the developer console, as the person's name does.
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
    return () => {
      reads.stop();
      removeEventListener("hashchange", reload);
      stop();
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
