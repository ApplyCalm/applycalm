import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import { Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dot, Icon } from "@applycalm/ui";
import type { AgentPart, AgentWords } from "../preview/model.ts";
import { useEffortWords, useSpeedWords } from "../settings/providers/TraitPickers.tsx";
import { isFast } from "./agent-pick.ts";
import { sideOf, wordOf } from "./live-agent.ts";

/** A part as ApplyCalm's word for it, or else Codex's own id, which reads left to right. */
function Part({
  word,
  id,
  picker = false,
}: {
  readonly word: string | undefined;
  readonly id: string;
  readonly picker?: boolean;
}) {
  if (!picker) return <span>{word ?? <bdi dir="ltr">{id}</bdi>}</span>;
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
  /** Fast shows as a bolt, as on the button of T3 Code's model picker, and not as a word. */
  readonly picker?: boolean;
}

/**
 * An agent by its Codex account, then each part it runs that is not Codex's own: the model, the
 * reasoning effort and a speed other than Standard. The account's name gives way first.
 */
export function AgentName({ agent, picker = false }: NameProps) {
  const { t } = useTranslation();
  const efforts = useEffortWords();
  const speeds = useSpeedWords();
  const { model, effort, serviceTier } = agent;
  const name = agent.name ?? t("composer.ownCodex");
  const drawn = picker && isFast(serviceTier);
  const parts: readonly (readonly [string, string | undefined, string])[] = [
    ...(model === null ? [] : [["model", undefined, model] as const]),
    ...(effort === null ? [] : [["effort", wordOf(efforts, effort), effort] as const]),
    ...(serviceTier === null || serviceTier === STANDARD_SPEED || drawn
      ? []
      : [["speed", wordOf(speeds, serviceTier), serviceTier] as const]),
  ];
  return (
    // A name cut short is told whole, as T3 Code's handoff line tells it.
    <span title={name} className="inline-flex min-w-0 items-center gap-2">
      <bdi className={picker ? "min-w-0 max-w-max flex-1 truncate" : "min-w-0 truncate"}>
        {name}
      </bdi>
      {parts.map(([key, word, id]) => (
        <span
          key={key}
          className={`inline-flex items-center gap-2 whitespace-nowrap ${picker ? "min-w-0 max-w-max flex-2" : "shrink-0"}`}
        >
          <Dot />
          <Part word={word} id={id} picker={picker} />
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
  const words: Record<AgentPart, Readonly<Partial<Record<string, string>>>> = {
    model: {},
    effort: useEffortWords(),
    speed: useSpeedWords(),
  };
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center justify-center gap-2">
      {sideOf(agent, changed).map((part, index) => (
        <span
          key={part === "default" ? part : part.part}
          className="inline-flex items-center gap-2 whitespace-nowrap"
        >
          {index === 0 ? null : <Dot />}
          {part === "default" ? (
            <span>{t("settings.providers.modelDefault")}</span>
          ) : (
            <Part word={wordOf(words[part.part], part.id)} id={part.id} />
          )}
        </span>
      ))}
    </span>
  );
}
