// The end of a run that reached the usage limit: when the limit resets, and the ways to wait for
// it, as T3 Code's "Usage limit reached" banner has them over its composer. Waiting leads before the
// reset, as Try again would only meet the limit once more, and Continue leads after it.
import { ArrowRightLeft, CircleAlert, Clock, Play, RotateCcw, X } from "lucide-react";
import {
  type ComponentProps,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { useFrameData } from "../frame/frame-data.ts";
import { useLocale } from "../i18n.ts";
import type { FeedItem } from "../preview/model.ts";
import { providerOf } from "../../shared/providers.ts";
import { agentName, providerName } from "../settings/providers/provider-words.ts";
import { useNowUntil } from "../use-now-until.ts";
import { whenWords } from "../when-words.ts";
import { EndLine, Said, SearchedWith } from "./EndLine.tsx";
import { KeepPlace } from "./feed-follow.ts";
import { changedWords, takesOverWords } from "./handover-words.ts";
import { type LimitEnd, type LimitNow, type LimitStep, limitStepOf } from "./limit-end.ts";
import { RunFixes } from "./RunFixes.tsx";
import { type RunActions, useRunActions } from "./run-actions.ts";
import { HandoverNote } from "./TrainingNote.tsx";
import { type LimitAct, useLimitSaves } from "./use-limit-saves.ts";

type Limits = NonNullable<RunActions["limits"]>;

/** A moment's words by the clock and the language of the page. */
function useWhen(at: Date) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (moment: Date) => whenWords(t, moment, at, locale);
}

/** Where the application is on the way to its reset, and when the person's snooze of it ends. */
interface Standing {
  readonly now: LimitNow;
  readonly step: LimitStep;
  /** The time it is now. */
  readonly at: Date;
  readonly snoozed: Date | undefined;
}

/** The snooze of the application that stands now, as the sidebar knows it. */
function useSnooze(application: string | undefined): string | null {
  const { threads } = useFrameData();
  return threads?.find((one) => one.applicationId === application)?.snoozedUntil ?? null;
}

/** What comes next, where the line above does not say all of it. */
function useNextWords({ now, step, at }: Standing, ran: LimitEnd["ran"]): string | undefined {
  const { t } = useTranslation();
  const when = useWhen(at);
  const { resetsAt, waitsFor, lapsed } = now;
  if (step === "waits" && waitsFor) return t("limits.goesOn", { when: when(waitsFor).when });
  if (step === "soon") return t("limits.goesOnSoon");
  if (step === "untimed") return t("limits.resetUnknown", { name: providerName(t, ran) });
  if (step === "reset") return lapsed ? t("limits.lapsedReset") : t("limits.hasReset");
  return lapsed && resetsAt ? t("limits.lapsed", { point: when(resetsAt).point }) : undefined;
}

interface ActProps extends Omit<ComponentProps<typeof Button>, "onClick"> {
  readonly act?: LimitAct;
  readonly off: boolean;
  readonly press: () => void;
}

// A long day or account name takes a second line in the narrowest pane, and the button grows with it.
const ROOM = {
  usual: "h-auto! min-h-9 py-1.5 text-start",
  small: "h-auto! min-h-8 py-1 text-start",
} as const;

/** A button that keeps the focus while it is off, as it is for a moment only. */
const Act = ({ act, off, press, size = "usual", ...look }: ActProps) => (
  <Button
    {...{ ...look, size }}
    className={ROOM[size]}
    data-act={act}
    aria-disabled={off}
    onClick={off ? undefined : press}
  />
);

/** Snooze until the reset, or how long the snooze lasts, with the way out of it. */
function Snoozing(props: Standing & { readonly off: boolean; readonly press: Presses }) {
  const { now, step, at, snoozed, off, press } = props;
  const { t } = useTranslation();
  const when = useWhen(at);
  if (snoozed)
    return (
      <>
        <span className="text-small">{t("limits.snoozed", { until: when(snoozed).until })}</span>
        <Act act="wake" size="small" off={off} press={press.wake}>
          {t("limits.wake")}
        </Act>
      </>
    );
  if (step !== "ahead" || !now.resetsAt) return null;
  return (
    <Act act="snooze" size="small" icon={Clock} off={off} press={press.snooze}>
      {t("limits.snooze", { until: when(now.resetsAt).until })}
    </Act>
  );
}

interface Presses {
  readonly goOn: () => void;
  readonly callOff: () => void;
  readonly snooze: () => void;
  readonly wake: () => void;
}

interface Saves extends Pick<ReturnType<typeof useLimitSaves>, "save"> {
  readonly before: string | null;
  readonly refuse: () => void;
}

/** What each press saves, and which button takes its place. */
function pressesOf(
  does: Limits,
  { run, resetsAt }: LimitNow,
  { save, before, refuse }: Saves,
): Presses {
  return {
    goOn: () => {
      void save(async () => {
        if (await does.wait(run)) return "callOff";
        refuse();
        return "snooze";
      }, "callOff");
    },
    callOff: () => {
      void save(async () => {
        await does.callOff();
        return "goOn";
      }, "goOn");
    },
    snooze: () => {
      void save(async () => {
        await does.snooze(resetsAt ?? null, before);
        return "wake";
      }, "wake");
    },
    wake: () => {
      void save(async () => {
        await does.snooze(null, before);
        return "snooze";
      }, "snooze");
    },
  };
}

interface LeadProps extends Standing {
  readonly off: boolean;
  readonly goOn: () => void;
}

/** The one press that gets the application on its way, over the others. */
function Lead({ now, step, at, snoozed, off, goOn }: LeadProps) {
  const { t } = useTranslation();
  const tryAgain = useRunActions()?.tryAgain;
  const when = useWhen(at);
  if (step === "reset")
    return (
      <Act kind="main" icon={Play} off={off} press={() => tryAgain?.()}>
        {t("run.continue")}
      </Act>
    );
  if (now.resetsAt === undefined) return null;
  // One that is snoozed for longer goes on only as the snooze ends.
  const goesOn = snoozed && snoozed > now.resetsAt ? snoozed : now.resetsAt;
  return (
    <Act act="goOn" kind="main" icon={Play} off={off} press={goOn}>
      {t("limits.wait", { when: when(goesOn).short })}
    </Act>
  );
}

/** What went wrong with the last press, in the place of every such line. */
const Problem = ({ words }: { readonly words: string }) => (
  <p role="alert" className="text-small text-danger">
    {words}
  </p>
);

type Fallback = NonNullable<LimitNow["fallback"]>;

interface FallbackWayProps extends Pick<LimitNow, "searches"> {
  readonly fallback: Fallback | undefined;
  /** The agent a press named that sent nothing, as Settings names another by now. */
  readonly refused: Fallback | undefined;
  readonly off: boolean;
  readonly press: (fallback: Fallback) => void;
  readonly openDataControls: Limits["openDataControls"];
}

/**
 * Holds the feed where it is as a press changes `shown`. Following its end would bring the button
 * that waits under the pointer, for a second press to meet.
 */
function usePressStays(shown: string) {
  const pressedAt = useRef<string>(undefined);
  const keep = useEffectEvent(useContext(KeepPlace));
  useLayoutEffect(() => {
    if (pressedAt.current !== undefined && pressedAt.current !== shown) keep("message");
  }, [shown]);
  return () => {
    pressedAt.current = shown;
  };
}

/** Goes on with the fallback agent, and says who gets the details, as this press is the yes to it. */
function FallbackWay(props: FallbackWayProps) {
  const { fallback, refused, off, press, openDataControls } = props;
  const { t } = useTranslation();
  const holds = usePressStays(JSON.stringify([fallback, refused]));
  const go = (next: Fallback) => {
    holds();
    press(next);
  };
  // Under the button, which stays where the pointer is.
  const changed = refused ? <Problem words={changedWords(t, refused, fallback)} /> : null;
  if (fallback === undefined) return changed;
  const says = takesOverWords(t, fallback, props.searches);
  return (
    <div className="flex flex-col items-start gap-1" data-part="limit-fallback">
      <Act icon={ArrowRightLeft} off={off} press={() => go(fallback)}>
        {t("limits.fallback", { name: agentName(t, fallback) })}
      </Act>
      {changed}
      {providerOf(fallback) === "codex" ? (
        <HandoverNote says={says} open={openDataControls} />
      ) : (
        <p className="text-small text-ink-muted">{says}</p>
      )}
    </div>
  );
}

interface WaysProps {
  readonly ran: LimitEnd["ran"];
  readonly does: Limits;
  readonly standing: Standing;
  /** The end of the snooze as it is saved, which the undo of another one puts back. */
  readonly before: string | null;
}

/** The buttons of the newest end. */
function Ways({ ran, does, standing, before }: WaysProps) {
  const { t } = useTranslation();
  const tryAgain = useRunActions()?.tryAgain;
  const [refused, setRefused] = useState(false);
  const [changed, setChanged] = useState<Fallback>();
  const { step, at, snoozed, now } = standing;
  // Once the limit has reset, the agent itself goes on.
  const fallback = step === "reset" || step === "soon" ? undefined : now.fallback;
  const when = useWhen(at);
  const canWait = step === "ahead" && now.canWait === true && !refused;
  const { row, save, failed, off } = useLimitSaves(
    // A press meant for one fallback agent must not reach another that took its name's place.
    [step, canWait, snoozed !== undefined, JSON.stringify(fallback)].join(" "),
  );
  const press = pressesOf(does, now, { save, before, refuse: () => setRefused(true) });
  const goOnWith = (next: Fallback) =>
    save(async () => {
      const kept = await does.goOnWith(now.run, next);
      setChanged(kept ? undefined : next);
      return undefined;
    });
  const waits = step === "waits" || step === "soon";
  // Beside a way that waits, the one that tries at once is small, as it meets the limit again.
  const small = waits || canWait;
  return (
    <div ref={row} className="flex flex-col items-start gap-3" data-part="limit-ways">
      {refused && step === "ahead" && now.resetsAt ? (
        <Problem words={t("limits.notWaiting", { point: when(now.resetsAt).point })} />
      ) : null}
      {failed ? <Problem words={t("limits.notSaved")} /> : null}
      {canWait || step === "reset" ? <Lead {...standing} off={off} goOn={press.goOn} /> : null}
      <FallbackWay
        {...{ ...now, fallback, off }}
        refused={changed}
        press={(next) => void goOnWith(next)}
        openDataControls={does.openDataControls}
      />
      <div className="flex flex-wrap items-center gap-2">
        {waits ? (
          <Act act="callOff" size="small" icon={X} off={off} press={press.callOff}>
            {t("limits.callOff")}
          </Act>
        ) : null}
        <Snoozing {...standing} off={off} press={press} />
        <RunFixes menu reason="usageLimit" off={off} />
        {small ? (
          <Act size="small" icon={RotateCcw} off={off} press={() => tryAgain?.()}>
            {t("limits.tryNow", { name: providerName(t, ran) })}
          </Act>
        ) : null}
      </div>
      {small || step === "reset" ? null : (
        <Act icon={RotateCcw} off={off} press={() => tryAgain?.()}>
          {t("run.tryAgain")}
        </Act>
      )}
    </div>
  );
}

interface LimitEndedProps {
  readonly item: Extract<FeedItem, { kind: "ended" }>;
  readonly limit: LimitEnd;
  /** No turn is due here, so the end only says what happened. */
  readonly off: boolean;
  /** Another agent can do this job, though the one picked now can't. */
  readonly otherAgent: boolean;
}

export function LimitEnded({ item, limit, off, otherAgent }: LimitEndedProps) {
  const { t } = useTranslation();
  const before = useSnooze(useRunActions()?.limits?.application);
  const until = before === null ? undefined : new Date(before);
  const { ran, now } = limit;
  const at = useNowUntil(now?.resetsAt, now?.waitsFor, until);
  const when = useWhen(at);
  const name = providerName(t, ran);
  const ahead = now?.resetsAt !== undefined && now.resetsAt > at;
  const words = ahead
    ? t("run.ended.usageLimitAt", { name, when: when(now.resetsAt).when })
    : t("run.ended.usageLimit", { name });
  return (
    <div className="flex flex-col items-start gap-3">
      <EndLine at={item.at} icon={CircleAlert} words={words} />
      {item.said === undefined ? null : <Said by={t("run.ended.agentSaid")} said={item.said} />}
      {off && otherAgent ? <RunFixes menu reason="usageLimit" /> : null}
      {now === undefined || off ? null : (
        <Next
          ran={ran}
          before={before}
          standing={{
            now,
            step: limitStepOf(now, at),
            at,
            snoozed: until !== undefined && until > at ? until : undefined,
          }}
        />
      )}
    </div>
  );
}

interface NextProps {
  readonly ran: LimitEnd["ran"];
  readonly before: string | null;
  readonly standing: Standing;
}

/** What comes next, and the ways to it. */
function Next({ ran, before, standing }: NextProps) {
  const words = useNextWords(standing, ran);
  const does = useRunActions()?.limits;
  return (
    <>
      {words === undefined ? null : (
        <p role="status" className="text-small" data-part="limit-next">
          {words}
        </p>
      )}
      <SearchedWith />
      {does === undefined ? null : <Ways {...{ ran, does, standing, before }} />}
    </>
  );
}
