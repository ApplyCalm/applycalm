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
import { count, sinceShort } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { NOW, WORKING_ON } from "../preview/data/index.ts";
import type { Application } from "../preview/model.ts";
import { FOCUS } from "../ui/Button.tsx";
import { CutText } from "../ui/CutText.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { SettingsState } from "../use-settings.ts";
import { NextStep } from "../applications/NextStep.tsx";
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

function Row({ application }: { readonly application: Application }) {
  const language = useLanguage();
  return (
    <span className="min-w-0 flex-1 text-small">
      <span className="flex items-baseline gap-2">
        <CutText
          data-role=""
          text={application.role}
          className="min-w-0 flex-1 font-medium text-ink"
        />
        <span className="shrink-0 text-meta text-ink-muted tabular-nums">
          {sinceShort(application.changed, NOW, language)}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <CutText text={application.company} className="min-w-0 flex-1 text-ink-muted" />
        <NextStep application={application} />
      </span>
    </span>
  );
}

function WorkingOn({ openId, onPick }: Pick<SidebarProps, "openId" | "onPick">) {
  const { t } = useTranslation();
  const language = useLanguage();
  const labelId = useId();
  return (
    <nav aria-labelledby={labelId} className="mt-5 flex min-h-0 flex-1 flex-col px-2">
      <p id={labelId} className="flex gap-2 px-2 pb-1 text-small font-medium text-ink-muted">
        <span>{t("frame.workingOn")}</span>
        <span className="font-normal tabular-nums">{count(WORKING_ON.length, language)}</span>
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
