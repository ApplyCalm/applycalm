// Which agent Settings opens for a person whose agent could not run: another one that is ready.
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { useEffect } from "react";
import type { ProviderId } from "../../../shared/providers.ts";
import { useFrameData } from "../../frame/frame-data.ts";
import type { ProviderRow } from "./ProvidersPanel.tsx";

/** The address after "settings/" of a row's own page. */
export const placeOf = ({ id, account }: ProviderRow): string =>
  account === undefined ? id : `codex/${account.id}`;

/**
 * The first ready agent of `rows` that is not `failed`, once every row before it is checked.
 * OpenCode and Pi don't count, as ApplyCalm can't tell whether a found one holds a key.
 */
export function otherReady(rows: readonly ProviderRow[], failed: ProviderId): string | undefined {
  const first = rows
    .filter(({ id }) => id !== failed)
    .find(
      ({ id, status }) =>
        status === "ready" || status === "checking" || (status === "found" && isCliProvider(id)),
    );
  return first === undefined || first.status === "checking" ? undefined : placeOf(first);
}

/** Opens the ready agent in the list's place, so a later check never changes what is open. */
export function useOtherAgent(rows: readonly ProviderRow[], failed: ProviderId | undefined) {
  const { base } = useFrameData();
  const place = failed === undefined ? undefined : otherReady(rows, failed);
  useEffect(() => {
    if (place !== undefined) location.replace(`${base}settings/${place}`);
  }, [base, place]);
}
