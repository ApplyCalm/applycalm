// The one text that connects an agent outside ApplyCalm (ARCHITECTURE §3.7). The person pastes it
// into a chat with the agent or follows it, as T3 Code's UseInAnotherAppDialog.tsx offers it.
import type { TFunction } from "i18next";
import type { OutsideAgentsView } from "../../../shared/outside-agents.ts";

export type OutsideOn = Extract<OutsideAgentsView, { readonly state: "on" }>;

/**
 * The name the agent lists ApplyCalm's two tools under. A Codex with a server named `applycalm` can't
 * run inside ApplyCalm (lockdown.ts, `checkServers`).
 */
const SERVER = "applycalm-jobs";

/** Neither the address nor the key holds a character a shell, TOML or JSON reads as its own. */
export function connectText(t: TFunction, { address, key }: OutsideOn): string {
  const header = `Bearer ${key}`;
  const claude = `claude mcp add --transport http --scope user ${SERVER} ${address} --header "Authorization: ${header}"`;
  const codex = [
    `[mcp_servers.${SERVER}]`,
    `url = "${address}"`,
    `http_headers = { Authorization = "${header}" }`,
  ].join("\n");
  const server = { type: "http", url: address, headers: { Authorization: header } };
  const others = JSON.stringify({ mcpServers: { [SERVER]: server } }, null, 2);
  return [
    t("settings.outside.text.intro"),
    `${t("settings.outside.text.claude")}\n${claude}`,
    `${t("settings.outside.text.codex")}\n${codex}`,
    `${t("settings.outside.text.others")}\n${others}`,
    t("settings.outside.text.use"),
    t("settings.outside.text.secret"),
  ].join("\n\n");
}
