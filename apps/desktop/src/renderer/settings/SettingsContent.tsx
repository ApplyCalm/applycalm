import type { ReactNode } from "react";
import type { SettingsState } from "../use-settings.ts";
import { BrowserSettings } from "./BrowserSettings.tsx";
import { GeneralSettings, SaveFailed } from "./GeneralSettings.tsx";
import type { Section } from "./sections.ts";

interface SettingsContentProps {
  readonly section: Section;
  readonly state: SettingsState;
  /** Providers: the person's own, or the preview's made-up ones. */
  readonly providers: ReactNode;
  /** The confirmed employer sites: the person's own, or the preview's made-up ones. */
  readonly sites: ReactNode;
  /** Your data, whose buttons the preview leaves made up. */
  readonly data: ReactNode;
  /** Advanced, whose choice the preview leaves unsaved. */
  readonly advanced: ReactNode;
}

/** The section that shows, when it is not Providers. */
function OtherSection({ section, state, sites, data, advanced }: SettingsContentProps) {
  if (section === "general") return <GeneralSettings state={state} />;
  if (section === "browser") return <BrowserSettings state={state} sites={sites} />;
  if (section === "data") return data;
  if (section === "advanced") return advanced;
  return null;
}

/** The content of the Settings section that shows. */
export function SettingsContent(props: SettingsContentProps) {
  const providers = props.section === "providers";
  // Providers stays, hidden, under the other sections, so a sign-in or an install it runs keeps
  // its controls when it shows again. A choice it could not save says so, as each section's does.
  return (
    <>
      <div className={providers ? "flex flex-col gap-3" : "hidden"}>
        {props.providers}
        <SaveFailed state={props.state} />
      </div>
      <OtherSection {...props} />
    </>
  );
}
