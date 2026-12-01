import {
  AppWindow,
  BriefcaseBusiness,
  FileText,
  type LucideIcon,
  MessagesSquare,
  Settings,
  UserRound,
} from "lucide-react";
import type { TFunction } from "i18next";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { sinceShort } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { NOW, WORKING_ON } from "../preview/data/index.ts";
import type { Application, Waiting } from "../preview/model.ts";
import { FOCUS } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { SettingsState } from "../use-settings.ts";
import { statusMark, statusWord } from "../workspace/words.ts";
import { PersonMenu } from "./PersonMenu.tsx";

export type Destination = "applications" | "workspace" | "profile" | "cv" | "answers" | "settings";

interface SidebarProps {
  readonly current: Destination;
  /** The application open in the Workspace. */
  readonly openId: string | undefined;
  readonly state: SettingsState;
  /** Called when the person picks an item, so the sidebar shown over the panes can hide. */
  readonly onPick?: (() => void) | undefined;
}

export function destinationName(t: TFunction, destination: Destination): string {
  const names: Record<Destination, string> = {
    applications: t("frame.applications"),
    workspace: t("frame.workspace"),
    profile: t("frame.profile"),
    cv: t("frame.cv"),
    answers: t("frame.answers"),
    settings: t("frame.settings"),
  };
  return names[destination];
}

const ITEM = `flex items-center gap-2 rounded-control px-2 ${FOCUS}`;

function Destinations({ current, onPick }: Pick<SidebarProps, "current" | "onPick">) {
  const { t } = useTranslation();
  const items: readonly { id: Destination; icon: LucideIcon; href: string }[] = [
    { id: "applications", icon: BriefcaseBusiness, href: "#preview/applications" },
    { id: "workspace", icon: AppWindow, href: "#preview/workspace" },
    { id: "profile", icon: UserRound, href: "#preview/profile" },
    { id: "cv", icon: FileText, href: "#preview/cv" },
    { id: "answers", icon: MessagesSquare, href: "#preview/answers" },
    { id: "settings", icon: Settings, href: "#settings" },
  ];
  return (
    <nav aria-label={t("frame.navigation")} className="px-2">
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={item.href}
              onClick={onPick}
              aria-current={item.id === current ? "page" : undefined}
              className={`${ITEM} h-8 text-body text-ink hover:bg-line aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent-ink`}
            >
              <Icon icon={item.icon} />
              {destinationName(t, item.id)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** What a row that waits on the person asks for next, so each such row says something different. */
function NextStep({ application }: { readonly application: Application }) {
  const { t } = useTranslation();
  if (application.waiting === undefined) return null;
  const mark = statusMark(application.status);
  const words: Record<Waiting, string> = {
    site: t("waiting.site"),
    fit: t("waiting.fit"),
    question: t("waiting.question"),
    cvChanges: t("waiting.cvChanges"),
    ready: statusWord(t, application.status),
  };
  return (
    <span className="flex shrink-0 items-center gap-1 text-meta text-ink-muted">
      <Icon icon={mark.icon} className={`size-3.5 ${mark.tone}`} />
      {words[application.waiting]}
    </span>
  );
}

function Row({ application }: { readonly application: Application }) {
  const language = useLanguage();
  return (
    <span className="min-w-0 flex-1 text-small">
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate font-medium text-ink">
          <bdi>{application.role}</bdi>
        </span>
        <span className="shrink-0 text-meta text-ink-muted tabular-nums">
          {sinceShort(application.changed, NOW, language)}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-ink-muted">
          <bdi>{application.company}</bdi>
        </span>
        <NextStep application={application} />
      </span>
    </span>
  );
}

function WorkingOn({ openId, onPick }: Pick<SidebarProps, "openId" | "onPick">) {
  const { t } = useTranslation();
  const labelId = useId();
  return (
    <nav aria-labelledby={labelId} className="mt-5 flex min-h-0 flex-1 flex-col px-2">
      <p id={labelId} className="px-2 pb-1 text-small font-medium text-ink-muted">
        {t("frame.workingOn")}
      </p>
      <ul className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
        {WORKING_ON.map((application) => (
          <li key={application.id}>
            <a
              href={`#preview/workspace/${application.id}`}
              onClick={onPick}
              aria-current={application.id === openId ? "page" : undefined}
              className={`${ITEM} h-11 hover:bg-line aria-[current=page]:bg-surface aria-[current=page]:ring-1 aria-[current=page]:ring-line`}
            >
              <Row application={application} />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The frame's sidebar: the product's name, the destinations, Working on, the person's menu. */
export function Sidebar({ current, openId, state, onPick }: SidebarProps) {
  const { t } = useTranslation();
  return (
    <div
      data-part="sidebar"
      className="flex h-full w-sidebar flex-col border-e border-line bg-sunken text-ink"
    >
      <div data-part="brand" className="flex h-12 shrink-0 items-center gap-2 px-4">
        <span aria-hidden="true" className="brand-mark size-5 shrink-0" />
        <span className="text-heading font-medium">{t("product")}</span>
      </div>
      <Destinations current={current} onPick={onPick} />
      <WorkingOn openId={openId} onPick={onPick} />
      <div className="border-t border-line p-2">
        <PersonMenu state={state} />
      </div>
    </div>
  );
}
