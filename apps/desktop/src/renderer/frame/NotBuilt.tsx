import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import type { SettingsState } from "../use-settings.ts";
import { AppFrame, type Destination, destinationName } from "./AppFrame.tsx";

const NOT_BUILT: ReadonlySet<string> = new Set(["applications", "profile", "cv", "answers"]);

/** A destination with no real screen yet. */
export function isNotBuilt(route: string | undefined): route is Destination {
  return route !== undefined && NOT_BUILT.has(route);
}

interface NotBuiltProps {
  readonly route: string;
  readonly current: Destination;
  readonly state: SettingsState;
}

/** A destination whose real screen is not built yet, as the owner chose on 2026-12-01. */
export function NotBuilt({ route, current, state }: NotBuiltProps) {
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current={current} state={state}>
      <div className="flex flex-1 flex-col">
        <PageHeader title={destinationName(t, current)} />
        <p className="px-4 py-6 text-body text-ink-muted">{t("frame.notBuilt")}</p>
      </div>
    </AppFrame>
  );
}
