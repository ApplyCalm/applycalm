// What the page says as the fallback agent takes an application over: who gets its details, and
// which agent it is where Settings names another one by the time of the press.
import type { TFunction } from "i18next";
import type { Told } from "../../shared/helper-recipient.ts";
import type { NamedAgent } from "../../shared/job.ts";
import { providerOf } from "../../shared/providers.ts";
import {
  agentName,
  cliWords,
  providerName,
  shownModel,
} from "../settings/providers/provider-words.ts";

/** The agent's name and the company that gets what it sends, which for Codex the account decides. */
function recipientOf(t: TFunction, agent: Told) {
  if (agent.cli) return cliWords(t, agent.cli);
  const name = providerName(t, providerOf(agent));
  return { name, vendor: agent.pi || agent.openCode ? agent.model?.split("/")[0] : undefined };
}

/**
 * Under the button that gives the application to `agent`, as that press is the yes to it. Where the
 * agent `searches` for the job first, OpenCode gives the words of it to a company of their own.
 */
export function takesOverWords(t: TFunction, agent: Told, searches = false): string {
  const { name, vendor } = recipientOf(t, agent);
  if (vendor === undefined) return t("limits.codexTakesOver", { name });
  return searches && agent.openCode
    ? t("limits.takesOverSearching", { name, vendor })
    : t("limits.takesOver", { name, vendor });
}

/** Under the message box of an application that `agent` is to start. */
export function goesToWords(t: TFunction, agent: Told): string {
  const { name, vendor } = recipientOf(t, agent);
  return vendor === undefined
    ? t("composer.toProviderThrough", { name })
    : t("composer.toVendor", { vendor, name });
}

/** Why a press for `pressed` sent nothing, once Settings names `now` as the fallback agent. */
export function changedWords(
  t: TFunction,
  pressed: NamedAgent,
  now: NamedAgent | undefined,
): string {
  if (now === undefined || JSON.stringify(now) === JSON.stringify(pressed))
    return t("limits.fallbackChanged");
  const name = agentName(t, now);
  const model = shownModel(now);
  const agent =
    name === agentName(t, pressed) && model ? t("limits.withModel", { name, model }) : name;
  return t("limits.fallbackNow", { agent, button: t("limits.fallback", { name }) });
}
