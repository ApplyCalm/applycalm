// A helper of the agent's or the person's, in the feed where it started, as T3 Code's row of a subagent: its task,
// how it stands and for how long, and its answer on one line, which opens to the whole of both.
import { Collapsible } from "@base-ui/react/collapsible";
import {
  Check,
  ChevronRight,
  CircleAlert,
  CircleQuestionMark,
  CircleStop,
  Hand,
  LoaderCircle,
  Square,
} from "lucide-react";
import { type ReactNode, useContext, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ContentText, CutText, Dot, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { useLocale } from "../i18n.ts";
import type { HelperRow } from "../preview/helper-row.ts";
import type { FeedItem } from "../preview/model.ts";
import { AgentName } from "./AgentName.tsx";
import { KeepPlace } from "./feed-follow.ts";
import { answerOf, askerOf, standingOf, taskOf } from "./helper-words.ts";
import { HelperAsk } from "./HelperAsk.tsx";
import { useRunActions } from "./run-actions.ts";
import { useStopPhase } from "./use-stop-phase.ts";
import { When } from "./When.tsx";

/**
 * Whether one line loses some of `text`, its breaks included. An open row keeps its answer. The
 * line is state, as a row that becomes a button draws a new one.
 */
function useCut(open: boolean, text: string | undefined) {
  const [line, setLine] = useState<HTMLSpanElement | null>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    if (line === null || open || text === undefined) return undefined;
    const measure = () => setCut(line.scrollWidth > line.clientWidth || text.includes("\n"));
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(line);
    return () => sizes.disconnect();
  }, [line, open, text]);
  return { line: setLine, cut };
}

export function StateIcon({ state }: Pick<HelperRow, "state">) {
  if (state === "working")
    return (
      <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
    );
  if (state === "finished") return <Icon icon={Check} className="text-ink-muted" />;
  if (state === "failed") return <Icon icon={CircleAlert} className="text-danger" />;
  if (state === "asking") return <Icon icon={Hand} className="text-attention" />;
  return (
    <Icon icon={state === "unknown" ? CircleQuestionMark : CircleStop} className="text-ink-muted" />
  );
}

/** Stops this helper alone. The turn that asked it goes on, and so do its other helpers. */
function StopHelper({ helper }: { readonly helper: HelperRow }) {
  const { t } = useTranslation();
  const stop = useRunActions()?.stopHelper;
  const { phase, press } = useStopPhase(String(helper.id), true);
  const stopNow = async () => {
    if (stop === undefined) return;
    const fail = press(false);
    try {
      await stop(helper.id);
    } catch (error) {
      fail();
      throw error;
    }
  };
  const stopping = phase === "pending";
  return (
    <IconButton
      icon={stopping ? LoaderCircle : Square}
      turning={stopping}
      name={t("feed.helper.stop")}
      title={stopping ? t("composer.stopping") : t("feed.helper.stop")}
      disabled={stopping}
      className={stopping ? "" : "[&_svg]:fill-current [&_svg]:text-danger"}
      onClick={() => void stopNow()}
    />
  );
}

/** A part of the line and the dot before it. The dot of a part that starts a line is cut off. */
function LinePart({ children }: { readonly children: ReactNode }) {
  return (
    <span className="flex min-w-0">
      <span className="flex h-[1lh] w-5 shrink-0 items-center justify-center">
        <Dot />
      </span>
      {children}
    </span>
  );
}

/** That it is a helper, how it stands and for how long, and the agent that does it. */
export function HelperStanding({ helper }: { readonly helper: HelperRow }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <span className="block min-w-0 overflow-x-clip text-ink-muted">
      <span className="-ms-5 flex flex-wrap">
        <LinePart>
          <span>{askerOf(t, helper)}</span>
        </LinePart>
        <LinePart>
          <span>{standingOf(t, helper, locale)}</span>
        </LinePart>
        {helper.agent === undefined ? null : (
          <LinePart>
            <AgentName wrap agent={helper.agent} />
          </LinePart>
        )}
      </span>
    </span>
  );
}

interface HeadProps {
  readonly helper: HelperRow;
  readonly open: boolean;
  readonly task: ReturnType<typeof useCut>;
  readonly result: ReturnType<typeof useCut>;
}

/** The lines the row shows while closed, and the task whole while open. */
function Head({ helper, open, task, result }: HeadProps) {
  const { t } = useTranslation();
  const asked = taskOf(t, helper);
  const answer = answerOf(t, helper);
  // Stop stands at the end of the task's line (HelperNote), and the lines under it take its width.
  const beside = helper.state === "working" ? "pe-10" : "";
  return (
    <>
      <span className={`flex min-w-0 gap-2 ${beside}`}>
        <span className="flex min-w-0 flex-1 flex-col">
          {open ? (
            <span
              dir="auto"
              className="font-medium [text-align:-webkit-match-parent] wrap-anywhere whitespace-pre-wrap"
            >
              {asked}
            </span>
          ) : (
            <CutText ref={task.line} text={asked} className="font-medium" />
          )}
        </span>
        {/* The chevron's room stays, so its coming never cuts a line that fits without it. */}
        <span className="mt-0.5 w-4 shrink-0">
          {open || task.cut || result.cut ? (
            <Icon
              icon={ChevronRight}
              pointing
              className={`text-ink-muted transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-90 rtl:-rotate-90" : ""}`}
            />
          ) : null}
        </span>
      </span>
      <HelperStanding helper={helper} />
      {open || answer === undefined ? null : (
        <CutText ref={result.line} text={answer} className="text-ink-muted" />
      )}
    </>
  );
}

/** The helper's words. They are a button only where a line cuts one of them. */
function HelperText({ helper }: { readonly helper: HelperRow }) {
  const { t } = useTranslation();
  const keepPlace = useContext(KeepPlace);
  const [open, setOpen] = useState(false);
  const task = useCut(open, taskOf(t, helper));
  const answer = answerOf(t, helper);
  const result = useCut(open, answer);
  const head = <Head helper={helper} open={open} task={task} result={result} />;
  const row = "flex w-full min-w-0 flex-col text-start";
  return (
    <Collapsible.Root
      open={open}
      onOpenChange={(now) => {
        keepPlace("message");
        setOpen(now);
      }}
      className="min-w-0"
    >
      {open || task.cut || result.cut ? (
        <Collapsible.Trigger className={`${row} rounded-control ${FOCUS}`}>
          {head}
        </Collapsible.Trigger>
      ) : (
        <div className={row}>{head}</div>
      )}
      {answer === undefined ? null : (
        <Collapsible.Panel>
          <ContentText className="pt-1 pe-6 wrap-anywhere whitespace-pre-wrap">
            {answer}
          </ContentText>
        </Collapsible.Panel>
      )}
    </Collapsible.Root>
  );
}

export function HelperNote({ item }: { readonly item: Extract<FeedItem, { kind: "helper" }> }) {
  return (
    <div data-part="helper" className="flex min-w-0 items-baseline gap-2 text-small">
      <When at={item.at} />
      <span className="mt-0.5 self-start">
        <StateIcon state={item.state} />
      </span>
      <div className="relative flex min-w-0 flex-1 flex-col gap-2">
        <HelperText helper={item} />
        {item.state === "asking" ? <HelperAsk helper={item} /> : null}
        {item.state === "working" ? (
          // The button is taller than the task's line, and stands level with it.
          <span className="absolute end-0 -top-1.5">
            <StopHelper helper={item} />
          </span>
        ) : null}
      </div>
    </div>
  );
}
