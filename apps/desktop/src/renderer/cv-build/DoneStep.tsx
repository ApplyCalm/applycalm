// The end of a CV built with the agent: the CV, and the way to what it was for.
import { Button, Icon } from "@applycalm/ui";
import { Check, FileText, Plus, UserRound, WandSparkles } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { BuildFor, BuildState, BuildStep } from "../../shared/cv-build.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { isSettings } from "../settings/sections.ts";
import { backTo, isBuild } from "./build-route.ts";
import { dropAllUnsent } from "./unsent.ts";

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
  dropAllUnsent();
  window.applycalm.endCvBuild().catch((error: unknown) => window.reportError(error));
};

/** What the last look for questions and the saves have to say, or nothing. */
function Said({ none = false, leftOut = 0 }: Pick<Done, "none" | "leftOut">) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <>
      {none ? <p className="text-body">{t("cvBuild.done.none")}</p> : null}
      {leftOut === 0 ? null : (
        <p className="text-body text-pretty">
          {t("cvBuild.done.leftOut", { count: leftOut, things: count(leftOut, locale) })}
        </p>
      )}
    </>
  );
}

type Done = Extract<BuildStep, { readonly kind: "done" }>;

interface DoneStepProps extends Pick<BuildState, "from" | "cv"> {
  readonly step: Done;
}

/** Where to go from here: what the CV was for first, and then the CV and My profile. */
function Ways({ from, cv }: Pick<BuildState, "from" | "cv">) {
  const { t } = useTranslation();
  const back = useWayBack(from);
  return (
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
  );
}

/** Whether the app shows another page than the one that builds a CV. */
const isElsewhere = () => !isBuild(location.hash.slice(1)) && !isSettings(location.hash.slice(1));

export function DoneStep({ step, from, cv }: DoneStepProps) {
  const { t } = useTranslation();
  // Left by the sidebar it is over too, so the next CV begins at the start.
  useEffect(
    () => () => {
      if (isElsewhere()) leaves();
    },
    [],
  );
  return (
    <section aria-labelledby="build-done" role="status" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="build-done" className="flex items-center gap-2 text-heading font-medium">
          <Icon icon={Check} className="text-success" />
          {cv === null ? t("cvBuild.done.goneTitle") : t("cvBuild.done.title")}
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
        <Said {...step} />
      </div>
      <Ways from={from} cv={cv} />
    </section>
  );
}
