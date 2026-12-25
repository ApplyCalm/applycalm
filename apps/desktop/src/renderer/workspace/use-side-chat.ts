// The side chat of the open application, read again each time the main process says it changed.
import { createContext, useEffect, useState } from "react";
import type { SideQuestion } from "../../shared/side-chat.ts";
import { latestReads } from "../latest.ts";
import { seeSide } from "./side-box.ts";

/** Its questions, the first asked first, or undefined where no side chat is read. */
export const SideChatContext = createContext<readonly SideQuestion[] | undefined>(undefined);

export function useSideChat(application: string): readonly SideQuestion[] | undefined {
  const [held, setHeld] = useState<{ of: string; questions: readonly SideQuestion[] }>();
  useEffect(() => {
    const reads = latestReads<readonly SideQuestion[]>((questions) =>
      setHeld({ of: application, questions }),
    );
    const read = () => void reads.read(() => window.applycalm.sideChat(application));
    read();
    const stop = window.applycalm.onSideChatChanged((changed) => {
      if (changed === application) read();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [application]);
  const questions = held?.of === application ? held.questions : undefined;
  useEffect(() => {
    if (questions !== undefined) seeSide(application, questions);
  }, [application, questions]);
  return questions;
}
