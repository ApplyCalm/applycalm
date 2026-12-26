import { type ReactNode, useState } from "react";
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
  /** What each AI used: the person's own counts, or the preview's made-up ones. */
  readonly usage: ReactNode;
  /** The confirmed sites: the person's own, or the preview's made-up ones. */
  readonly sites: ReactNode;
  /** The phones that may connect: the person's own, or the preview's made-up ones. */
  readonly phones: ReactNode;
  /** The agents outside the app: the person's own, or the preview's made-up ones. */
  readonly outside: ReactNode;
  /** Your data, whose buttons the preview leaves made up. */
  readonly data: ReactNode;
  /** Advanced, whose choice the preview leaves unsaved. */
  readonly advanced: ReactNode;
}

/** General, which says that a choice was not saved once, where the person made it. */
function General({ state }: { readonly state: SettingsState }) {
  const [inBackground, setInBackground] = useState(false);
  const partOf = (background: boolean): SettingsState => ({
    settings: state.settings,
    saveFailed: state.saveFailed && inBackground === background,
    choose: (change) => {
      setInBackground(background);
      state.choose(change);
    },
    saveWith: (save) => {
      setInBackground(background);
      return state.saveWith(save);
    },
  });
  const rest = partOf(false);
  return (
    <>
      <GeneralSettings state={rest} />
      <SettleAfter state={rest} />
      <FollowUpAfter state={rest} />
      <BackgroundActivity state={partOf(true)} />
      <WhileWorking state={rest} />
    </>
  );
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
      {part("general", <General state={state} />)}
      {part("shortcuts", <ShortcutsSettings state={state} />)}
      {part("browser", <BrowserSettings state={state} sites={props.sites} />)}
      {part("phones", props.phones)}
      {part("outside", props.outside)}
      {part("data", props.data)}
      {part("advanced", props.advanced)}
      {/* Last, as its choices are in the page while hidden, and General's are found by their place. */}
      {part("usage", props.usage)}
    </>
  );
}
