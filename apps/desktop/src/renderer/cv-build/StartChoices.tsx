// What the agent starts from: a page about the person, a file they have, or nothing.
import { Button, Icon, PAGE_ICON } from "@applycalm/ui";
import { FileUp, Globe, type LucideIcon, MessageCircleQuestion } from "lucide-react";
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import type { BuildFor, BuildStart } from "../../shared/cv-build.ts";
import { Notice } from "../cv-import/RunNotice.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import type { BuildSteps } from "./use-build.ts";

interface WayProps {
  readonly icon: LucideIcon;
  readonly hue: keyof typeof PAGE_ICON;
  readonly title: string;
  readonly text: string;
  readonly go: string;
  readonly main?: boolean;
  readonly busy: boolean;
  readonly onGo: () => void;
}

function Way({ icon, hue, title, text, go, main = false, busy, onGo }: WayProps) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-line bg-raised p-4">
      <Icon icon={icon} className={PAGE_ICON[hue]} />
      <div className="flex min-w-64 flex-1 flex-col gap-1">
        <h3 className="text-body font-medium">{title}</h3>
        <p className="text-small text-pretty text-ink-muted">{text}</p>
      </div>
      <Button kind={main ? "main" : "quiet"} disabled={busy} onClick={onGo}>
        {go}
      </Button>
    </li>
  );
}

interface StartChoicesProps {
  readonly from: BuildFor;
  readonly steps: BuildSteps;
}

export function StartChoices({ from, steps }: StartChoicesProps) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const [held, setHeld] = useState(false);
  const go = (start: BuildStart) =>
    void steps.run(async () => {
      const started = await window.applycalm.startCvBuild({ start, from });
      setHeld(!started);
      if (started && start === "file") address.go("#cv/import/build");
    });
  const way = { busy: steps.busy };
  return (
    <section aria-labelledby="build-start" className="flex flex-col gap-3">
      <h2 id="build-start" className="text-heading font-medium">
        {t("cvBuild.start.question")}
      </h2>
      {held ? (
        <Notice icon={FileUp} iconClass="text-attention" title={t("cvBuild.start.busy")}>
          <div className="mt-2">
            <PageLink to="cv/import" words={t("cvBuild.start.busyOpen")} />
          </div>
        </Notice>
      ) : null}
      <ul className="flex flex-col gap-3">
        <Way
          {...way}
          main
          icon={Globe}
          hue="sky"
          title={t("cvBuild.start.page")}
          text={t("cvBuild.start.pageText")}
          go={t("cvBuild.start.pageGo")}
          onGo={() => go("page")}
        />
        <Way
          {...way}
          icon={FileUp}
          hue="pink"
          title={t("cvBuild.start.file")}
          text={t("cvBuild.start.fileText")}
          go={t("cvBuild.start.fileGo")}
          onGo={() => go("file")}
        />
        <Way
          {...way}
          icon={MessageCircleQuestion}
          hue="copper"
          title={t("cvBuild.start.nothing")}
          text={t("cvBuild.start.nothingText")}
          go={t("cvBuild.start.nothingGo")}
          onGo={() => go("nothing")}
        />
      </ul>
    </section>
  );
}
