import type { ReactNode } from "react";
import type { SettingsState } from "../use-settings.ts";
import { BackgroundActivity } from "./BackgroundActivity.tsx";
import { BrowserSettings } from "./BrowserSettings.tsx";
import { GeneralSettings, SaveFailed } from "./GeneralSettings.tsx";
import type { Section } from "./sections.ts";
import { FollowUpAfter } from "./FollowUpAfter.tsx";
import { SettleAfter } from "./SettleAfter.tsx";
import { ShortcutsSettings } from "./ShortcutsSettings.tsx";
import { WhileWorking } from "./WhileWorking.tsx";

interface SettingsContentProps {
  readonly section: Section;
  readonly state: SettingsState;
  /** Providers: the person's own, or the preview's made-up ones. */
  readonly providers: ReactNode;
  /** The confirmed sites: the person's own, or the preview's made-up ones. */
  readonly sites: ReactNode;
  /** The phones that may connect: the person's own, or the preview's made-up ones. */
  readonly phones: ReactNode;
  /** Your data, whose buttons the preview leaves made up. */
  readonly data: ReactNode;
  /** Advanced, whose choice the preview leaves unsaved. */
  readonly advanced: ReactNode;
}

/** The content of every Settings section, of which only the section in the address shows. */
export function SettingsContent(props: SettingsContentProps) {
  const { section, state } = props;
  // Each section stays, hidden, under the one that shows, as all did on the one Settings page: a
  // sign-in, an install, a Remove that failed or an export keeps its controls and its word.
  const part = (name: Section, content: ReactNode) => (
    <div className={name === section ? "contents" : "hidden"}>{content}</div>
  );
  return (
    <>
      {part(
        "providers",
        <div className="flex flex-col gap-3">
          {props.providers}
          <SaveFailed state={state} />
        </div>,
      )}
      {part(
        "general",
        <>
          <GeneralSettings state={state} />
          <SettleAfter state={state} />
          <FollowUpAfter state={state} />
          <BackgroundActivity state={state} />
          <WhileWorking state={state} />
        </>,
      )}
      {part("shortcuts", <ShortcutsSettings state={state} />)}
      {part("browser", <BrowserSettings state={state} sites={props.sites} />)}
      {part("phones", props.phones)}
      {part("data", props.data)}
      {part("advanced", props.advanced)}
    </>
  );
}
