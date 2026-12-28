// The end of a CV built with the agent: the CV, and the way to what it was for.
import { Button, Icon } from "@applycalm/ui";
import { Check, FileText, Plus, UserRound, WandSparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { BuildFor, BuildState } from "../../shared/cv-build.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { backTo } from "./build-route.ts";

function useWayBack(from: BuildFor): { readonly to: string; readonly words: string } | undefined {
  const { t } = useTranslation();
  const to = backTo(from);
  if (to === undefined) return undefined;
  if (from === "setup") return { to, words: t("cvBuild.done.setup") };
  const words = typeof from === "number" ? t("cvBuild.done.application") : t("cvBuild.done.find");
  return { to, words };
}

/** Each of its links and buttons ends it, as the CV has its own page from here on. */
const leaves = () => {
  window.applycalm.endCvBuild().catch((error: unknown) => window.reportError(error));
};

export function DoneStep({ from, cv }: Pick<BuildState, "from" | "cv">) {
  const { t } = useTranslation();
  const back = useWayBack(from);
  return (
    <section aria-labelledby="build-done" role="status" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="build-done" className="flex items-center gap-2 text-heading font-medium">
          <Icon icon={Check} className="text-success" />
          {t("cvBuild.done.title")}
        </h2>
        {cv === null ? (
          <p className="text-body">{t("cvBuild.done.gone")}</p>
        ) : (
          <>
            <p className="text-body font-medium wrap-anywhere">
              <bdi>{cv.name}</bdi>
            </p>
            <p className="text-body text-pretty text-ink-muted">{t("cvBuild.done.next")}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {back === undefined ? (
          <PageLink
            kind="main"
            size="usual"
            icon={Plus}
            to="workspace/new"
            words={t("cvBuild.done.apply")}
            onPress={leaves}
          />
        ) : (
          <PageLink kind="main" size="usual" {...back} onPress={leaves} />
        )}
        <div className="flex flex-wrap gap-2">
          {cv === null ? null : (
            <PageLink
              size="usual"
              icon={FileText}
              to={`cv/${cv.id}`}
              words={t("cvBuild.done.open")}
              onPress={leaves}
            />
          )}
          <PageLink
            size="usual"
            icon={UserRound}
            to="profile"
            words={t("import.openProfile")}
            onPress={leaves}
          />
          <Button icon={WandSparkles} onClick={leaves}>
            {t("cvBuild.done.another")}
          </Button>
        </div>
      </div>
    </section>
  );
}
