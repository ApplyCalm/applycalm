// The part of the agent pane under the header, which the side chat takes while it is open. What it
// covers stays drawn and keeps its place, as T3 Code keeps the thread beside its side chat.
import { type ReactNode, use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { JobView } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import type { SideQuestion } from "../../shared/side-chat.ts";
import type { Waiting } from "../preview/model.ts";
import { useKept } from "./kept.ts";
import { sides } from "./side-box.ts";
import { SideChat } from "./SideChat.tsx";
import { SideChatContext } from "./use-side-chat.ts";
import { joined, shortened } from "./voice.ts";

/** Says the end of each question that ends while the page is open, whether or not the chat is. */
function SideSaid({ questions }: { readonly questions: readonly SideQuestion[] | undefined }) {
  const { t } = useTranslation();
  const working = useRef<number>(undefined);
  const region = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const last = questions?.at(-1);
    if (last?.state === "working") {
      working.current = last.id;
      return;
    }
    if (last === undefined || last.id !== working.current || region.current === null) return;
    working.current = undefined;
    const { answer } = last;
    if (last.state === "failed") region.current.textContent = t("side.saidFailed");
    else if (answer !== null)
      region.current.textContent = joined([t("side.saidAnswer"), shortened(answer) ?? answer]);
  }, [questions, t]);
  return <p ref={region} data-part="side-said" aria-live="polite" className="sr-only" />;
}

interface SideRoomProps {
  readonly application: string;
  /** The application, once it is read. */
  readonly view: JobView | undefined;
  readonly settings: Settings;
  /** What the application waits on the person for, under an open side chat. */
  readonly waiting: Waiting | undefined;
  readonly children: ReactNode;
}

export function SideRoom({ application, view, settings, waiting, children }: SideRoomProps) {
  const questions = use(SideChatContext);
  const [{ open }] = useKept(sides, application);
  const shows = open && view !== undefined && questions !== undefined;
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Hidden and not gone, so the feed keeps its place. Its live regions show themselves again. */}
      <div className={`flex min-h-0 flex-1 flex-col ${shows ? "invisible" : ""}`}>{children}</div>
      <SideSaid key={application} questions={questions} />
      {shows ? (
        <SideChat key={application} {...{ application, view, settings, questions, waiting }} />
      ) : null}
    </div>
  );
}
