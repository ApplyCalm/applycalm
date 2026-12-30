// The preview's page for an address of the app that it does not draw.
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { PageHeader } from "@applycalm/ui";
import { AppFrame, type Destination, destinationName } from "../frame/AppFrame.tsx";
import type { SettingsState } from "../use-settings.ts";

interface Missing {
  readonly title: string;
  /** Its place in the navigation. The set-up has none. */
  readonly current: Destination | undefined;
}

/** The page of `current` in the navigation. */
export const pageOf = (t: TFunction, current: Destination): Missing => ({
  title: destinationName(t, current),
  current,
});

/** The page of the app at `path` that the preview's own pages link to and do not draw, if any. */
export function missingAt([page, id]: readonly string[], t: TFunction): Missing | undefined {
  if (page === "find") return pageOf(t, page);
  if (page === "setup") return { title: t("setup.name"), current: undefined };
  if (page === "cv" && id === "build") return { title: t("cvBuild.title"), current: page };
  return undefined;
}

interface NotDrawnProps extends Missing {
  readonly route: string;
  readonly state: SettingsState;
}

export function NotDrawn({ route, title, current, state }: NotDrawnProps) {
  const { t } = useTranslation();
  return (
    <AppFrame screen={route} current={current} state={state}>
      <div className="flex flex-1 flex-col">
        <PageHeader title={title} />
        <p className="px-4 py-6 text-body text-ink-muted">{t("preview.notDrawn")}</p>
      </div>
    </AppFrame>
  );
}
