import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import { Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dot, Icon } from "@applycalm/ui";
import type { AgentPart, AgentWords } from "../preview/model.ts";
import { useEffortWords, useSpeedWords } from "../settings/providers/TraitPickers.tsx";
import { runnerName, shownModel } from "../settings/providers/provider-words.ts";
import { isFast } from "./agent-pick.ts";
import { sideOf, wordOf } from "./live-agent.ts";

/** A dot on the first line of the part after it, which may break onto a second, as Frame's. */
function FirstLineDot() {
  return (
    <span className="flex h-[1lh] shrink-0 items-center">
      <Dot />
    </span>
  );
}

interface PartProps {
  readonly picker?: boolean;
  readonly word: string | undefined;
  readonly id: string;
  /** An id has no space to wrap at, so in the feed it breaks anywhere, as T3 Code's wrapped row. */
  readonly breaks?: boolean;
}

/** A part as ApplyCalm's word for it, or else Codex's own id, which reads left to right. */
function Part({ word, id, picker = false, breaks = false }: PartProps) {
  if (!picker)
    return (
      <span className={breaks ? "min-w-0 wrap-anywhere" : undefined}>
        {word ?? <bdi dir="ltr">{id}</bdi>}
      </span>
    );
  return word === undefined ? (
    <bdi className="truncate" dir="ltr" title={id}>
      {id}
    </bdi>
  ) : (
    <span className="truncate" title={word}>
      {word}
    </span>
  );
}

interface NameProps {
  readonly agent: AgentWords;
  /** The model's own name, where its provider's list is at hand. */
  readonly modelName?: string | undefined;
  /** The model's name where it stands first and its account second, as to compare two models. */
  readonly modelFirst?: string | undefined;
  /** Fast shows as a bolt, as on the button of T3 Code's model picker, and not as a word. */
  readonly picker?: boolean;
  /** The parts after the name go on to a next line before the name is cut, as in the feed. */
  readonly wrap?: boolean;
}

/**
 * An agent by its account, then each part it runs that is not Codex's own: the model, the
 * reasoning effort and a speed other than Standard. On a button the account's name gives way first.
 */
export function AgentName(props: NameProps) {
  const { agent, modelName, modelFirst, picker = false, wrap = false } = props;
  const { t } = useTranslation();
  const efforts = useEffortWords();
  const speeds = useSpeedWords();
  const { effort, serviceTier } = agent;
  const model = shownModel(agent);
  // The button has the provider's mark beside the name.
  const runner = runnerName(t, agent, picker);
  const name = modelFirst ?? runner;
  const drawn = picker && isFast(serviceTier);
  const parts: readonly (readonly [string, string | undefined, string])[] = [
    ...(modelFirst === undefined ? [] : [["runner", runner, runner] as const]),
    ...(model === null || modelFirst !== undefined
      ? []
      : [["model", undefined, modelName ?? model] as const]),
    ...(effort === null ? [] : [["effort", wordOf(efforts, effort), effort] as const]),
    ...(serviceTier === null || serviceTier === STANDARD_SPEED || drawn
      ? []
      : [["speed", wordOf(speeds, serviceTier), serviceTier] as const]),
  ];
  return (
    // A name cut short is told whole, as T3 Code's handoff line tells it.
    <span
      title={name}
      className={`inline-flex min-w-0 items-center gap-2 ${wrap ? "flex-wrap gap-y-1" : ""}`}
    >
      <bdi className={picker ? "min-w-0 max-w-max flex-1 truncate" : "min-w-0 truncate"}>
        {name}
      </bdi>
      {parts.map(([key, word, id]) => (
        <span
          key={key}
          className={`inline-flex gap-2 ${picker ? "min-w-0 max-w-max flex-2 items-center whitespace-nowrap" : wrap ? "min-w-0 items-start" : "shrink-0 items-center whitespace-nowrap"}`}
        >
          {wrap ? <FirstLineDot /> : <Dot />}
          <Part word={word} id={id} picker={picker} breaks={wrap} />
        </span>
      ))}
      {drawn ? (
        <span className="inline-flex shrink-0 items-center">
          <Icon icon={Zap} />
          <span className="sr-only">{t("composer.fastOn")}</span>
        </span>
      ) : null}
    </span>
  );
}

interface SideProps {
  readonly agent: AgentWords;
  readonly changed: readonly AgentPart[];
}

/** One side of a change inside an account: the parts that changed and no other (live-agent.ts). */
export function AgentSide({ agent, changed }: SideProps) {
  const { t } = useTranslation();
  const tool = agent.cli ?? (agent.pi ? "pi" : agent.openCode ? "opencode" : undefined);
  const words: Record<AgentPart, Readonly<Partial<Record<string, string>>>> = {
    model: {},
    effort: useEffortWords(),
    speed: useSpeedWords(),
  };
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {sideOf({ ...agent, model: shownModel(agent) }, changed).map((part, index) => (
        <span
          key={part === "default" ? part : part.part}
          className="inline-flex min-w-0 items-start gap-2"
        >
          {index === 0 ? null : <FirstLineDot />}
          {part === "default" ? (
            <span>
              {tool
                ? t("settings.providers.effortToolDefault")
                : t("settings.providers.modelDefault")}
            </span>
          ) : (
            <Part word={wordOf(words[part.part], part.id)} id={part.id} breaks />
          )}
        </span>
      ))}
    </span>
  );
}
