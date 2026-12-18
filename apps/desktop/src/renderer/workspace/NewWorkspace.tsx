import { BookmarkPlus, Building2, Link } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { use, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SidebarButton } from "@applycalm/ui";
import { SENT_MAX, sentJob } from "../../shared/sent-job.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { AgentPane } from "./AgentPane.tsx";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { NewBrowserPane } from "./BrowserPane.tsx";
import { Composer } from "./Composer.tsx";
import { DraftOwnerContext } from "./kept.ts";
import { LiveBrowserPane } from "./LiveBrowser.tsx";
import { TrainingNote } from "./TrainingNote.tsx";
import { isNewWorkspaceHash, linkStarter, type LinkStarter } from "./new-start.ts";

interface NewWorkspaceProps {
  readonly route: string;
  readonly state: SettingsState;
  /** Drives the real tab, where a preview page draws the browser from the design. */
  readonly live?: boolean;
}

/** One of the three ways to add a job (PRD, Journey B step 1). */
function Way({ icon, text }: { readonly icon: LucideIcon; readonly text: string }) {
  return (
    <li className="flex items-start gap-3">
      <Icon icon={icon} className="mt-0.5 text-ink-muted" />
      <span>{text}</span>
    </li>
  );
}

/**
 * Where the feed will be: the ways to add a job, what the agent does first, and what a personal
 * ChatGPT plan may do with what Codex sends.
 */
function AddJob({
  live,
  model,
  piModel,
}: {
  readonly piModel: string | undefined;
  readonly live: boolean;
  readonly model: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="add-job"
      className="mb-2 flex min-h-0 flex-1 flex-col justify-end-safe gap-4 overflow-y-auto px-4 pt-2 pb-4"
    >
      <h2 id="add-job" className="text-heading font-medium">
        {t("start.title")}
      </h2>
      <ul className="flex flex-col gap-3 text-body">
        <Way icon={Link} text={t("start.link")} />
        {piModel ? null : <Way icon={Building2} text={t("start.named")} />}
        <Way icon={BookmarkPlus} text={t("start.browse")} />
      </ul>
      <p className="text-small text-ink-muted">{t("start.next")}</p>
      {piModel ? (
        <div className="flex flex-col gap-2 text-small text-ink-muted">
          <p className="wrap-anywhere">{t("training.pi", { model: piModel })}</p>
          <p>{t("settings.providers.pi.link")}</p>
        </div>
      ) : model ? (
        <div className="flex flex-col gap-2 text-small text-ink-muted">
          <p className="wrap-anywhere">{t("training.openCode", { model })}</p>
          <p>{t("settings.providers.openCode.search")}</p>
        </div>
      ) : (
        <TrainingNote open={live ? () => window.applycalm.openDataControls() : undefined} />
      )}
    </section>
  );
}

/** The Workspace with no application open, waiting for a job (PRD, Journey B step 1). */
export function NewWorkspace({ route, state, live = false }: NewWorkspaceProps) {
  const { t } = useTranslation();
  const starter = useRef<LinkStarter | undefined>(undefined);
  // Under Settings the job opens behind it, so Close goes back to the application.
  const address = use(PageAddressContext);
  useEffect(() => {
    const current = linkStarter({
      start: (sent) => window.applycalm.startJob(sent),
      open: (application) => {
        address.go(`#workspace/${application}`);
      },
      stillHere: () => isNewWorkspaceHash(address.current()),
    });
    starter.current = current;
    return () => {
      current.leave();
    };
  }, [address]);
  return (
    <AppFrame screen={route} current="workspace" state={state}>
      <AgentPane>
        <header className="flex items-start gap-2 border-b border-line px-4 pt-3 pb-4">
          <SidebarButton />
          <h1 className="text-title leading-snug font-semibold">{t("start.newApplication")}</h1>
        </header>
        <AddJob
          piModel={state.settings.piModel}
          live={live}
          model={state.settings.openCode?.model}
        />
        {/* A link written and not sent is there when the person comes back (kept.ts). */}
        <DraftOwnerContext value={live ? "new" : undefined}>
          <Composer
            working={false}
            placeholder={state.settings.piModel ? t("start.askLink") : t("start.ask")}
            max={SENT_MAX}
            {...(live
              ? {
                  // The box sends its words trimmed, so the spaces around them count for nothing.
                  canSend: (text: string) => {
                    const job = sentJob(text.trim());
                    return state.settings.piModel ? job.kind === "link" : job.kind !== "none";
                  },
                  // A start that fails gives the words back to the box, with its line.
                  onSend: async (text: string) => {
                    await starter.current?.send(text);
                    return undefined;
                  },
                }
              : {})}
          />
        </DraftOwnerContext>
      </AgentPane>
      {live ? <LiveBrowserPane /> : <NewBrowserPane />}
    </AppFrame>
  );
}
