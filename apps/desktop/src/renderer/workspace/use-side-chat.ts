// The side chat of the open application, read again each time the main process says it changed.
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SideQuestion } from "../../shared/side-chat.ts";
import { latestReads } from "../latest.ts";
import { seeSide } from "./side-box.ts";

interface Read {
  /** Its questions, the first asked first, or undefined where no side chat was read yet. */
  readonly questions: readonly SideQuestion[] | undefined;
  /** The last read failed, so the questions may be older than what is kept. */
  readonly failed: boolean;
}

export interface SideChatRead extends Read {
  readonly again: () => Promise<void>;
}

const UNREAD: Read = { questions: undefined, failed: false };

export const SideChatContext = createContext<SideChatRead>({
  ...UNREAD,
  again: () => Promise.resolve(),
});

/** The questions of `application`, or undefined when they could not be read. */
async function questionsOf(application: string): Promise<readonly SideQuestion[] | undefined> {
  try {
    return await window.applycalm.sideChat(application);
  } catch (error) {
    // The side chat says that it could not be read. The cause goes to the developer console.
    console.error(error);
    return undefined;
  }
}

export function useSideChat(application: string): SideChatRead {
  const [held, setHeld] = useState<Read & { readonly of: string }>();
  const readRef = useRef(() => Promise.resolve());
  useEffect(() => {
    const reads = latestReads<readonly SideQuestion[] | undefined>((questions) =>
      setHeld((before) => {
        if (questions !== undefined) return { of: application, questions, failed: false };
        const known = before?.of === application ? before.questions : undefined;
        return { of: application, questions: known, failed: true };
      }),
    );
    const read = () => reads.read(() => questionsOf(application));
    readRef.current = read;
    void read();
    const stop = window.applycalm.onSideChatChanged((changed) => {
      if (changed === application) void read();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [application]);
  const again = useCallback(() => readRef.current(), []);
  const { questions, failed } = held?.of === application ? held : UNREAD;
  useEffect(() => {
    if (questions !== undefined) seeSide(application, questions);
  }, [application, questions]);
  return useMemo(() => ({ questions, failed, again }), [questions, failed, again]);
}
