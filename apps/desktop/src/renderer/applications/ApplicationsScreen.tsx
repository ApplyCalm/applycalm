import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListedApplication } from "../../shared/applications.ts";
import type { Listed } from "../preview/model.ts";
import type { SettingsState } from "../use-settings.ts";
import { Applications } from "./Applications.tsx";

type Loaded = { readonly rows: readonly ListedApplication[] } | { readonly failed: true };

/** A row as the list draws it. A job not read yet goes by "New application" until it is. */
function listedOf(row: ListedApplication, untitled: string): Listed {
  return {
    id: row.id,
    role: row.role ?? untitled,
    company: row.company ?? "",
    ...(row.location === null ? {} : { location: row.location }),
    ...(row.route === null ? {} : { route: row.route }),
    status: row.status,
    changed: new Date(row.changedAt),
    ...(row.postingClosedAt === null ? {} : { postingClosed: new Date(row.postingClosedAt) }),
  };
}

const hrefOf = (application: Listed) => `#applications/${application.id}`;

/** The Applications page on the workspace's own applications, read once each time it opens. */
export function ApplicationsScreen({
  route,
  state,
}: {
  readonly route: string;
  readonly state: SettingsState;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [now] = useState(() => new Date());
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const rows = await window.applycalm.listApplications();
        if (current) setLoaded({ rows });
      } catch (error) {
        // The page says the applications could not be read. The cause goes to the console.
        console.error(error);
        if (current) setLoaded({ failed: true });
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, []);
  const untitled = t("start.newApplication");
  const applications = useMemo(
    () =>
      loaded !== undefined && "rows" in loaded
        ? loaded.rows.map((row) => listedOf(row, untitled))
        : undefined,
    [loaded, untitled],
  );
  return (
    <Applications
      route={route}
      applications={applications}
      readFailed={loaded !== undefined && "failed" in loaded}
      now={now}
      selectedId={route.split("/")[1]}
      hrefOf={hrefOf}
      state={state}
    />
  );
}
