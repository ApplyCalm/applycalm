import { STANDARD_SPEED } from "@applycalm/harness-bridge/codex/traits";
import { useTranslation } from "react-i18next";
import { Dot } from "@applycalm/ui";
import type { AgentWords } from "../preview/model.ts";
import { useEffortWords, useSpeedWords } from "../settings/providers/TraitPickers.tsx";

/**
 * An agent by its Codex account, then each part it runs that is not Codex's own: the model, the
 * reasoning effort and a speed other than Standard. The account's name gives way first.
 */
export function AgentName({ agent }: { readonly agent: AgentWords }) {
  const { t } = useTranslation();
  const efforts = useEffortWords();
  const speeds = useSpeedWords();
  const { name, model, effort, serviceTier } = agent;
  // Each part as ApplyCalm's word for it, or else Codex's own id, which reads left to right.
  const parts: readonly (readonly [string, string | undefined, string])[] = [
    ...(model === null ? [] : [["model", undefined, model] as const]),
    ...(effort === null ? [] : [["effort", efforts[effort], effort] as const]),
    ...(serviceTier === null || serviceTier === STANDARD_SPEED
      ? []
      : [["speed", speeds[serviceTier], serviceTier] as const]),
  ];
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <bdi className="min-w-0 truncate">{name ?? t("composer.ownCodex")}</bdi>
      {parts.map(([key, word, id]) => (
        <span key={key} className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap">
          <Dot />
          <span>{word ?? <bdi dir="ltr">{id}</bdi>}</span>
        </span>
      ))}
    </span>
  );
}
