import type { ReactNode } from "react";
import type { SettingsState } from "../use-settings.ts";
import { AdvancedSettings } from "./AdvancedSettings.tsx";
import { BrowserSettings } from "./BrowserSettings.tsx";
import { DataSettings } from "./DataSettings.tsx";
import { GeneralSettings } from "./GeneralSettings.tsx";
import type { Section } from "./sections.ts";

interface SettingsContentProps {
  readonly section: Section;
  readonly state: SettingsState;
  /** Providers: the person's own, or the preview's made-up ones. */
  readonly providers: ReactNode;
  /** The confirmed employer sites: the person's own, or the preview's made-up ones. */
  readonly sites: ReactNode;
}

/** The content of the Settings section that shows. */
export function SettingsContent({ section, state, providers, sites }: SettingsContentProps) {
  if (section === "general") return <GeneralSettings state={state} />;
  if (section === "browser") return <BrowserSettings state={state} sites={sites} />;
  if (section === "data") return <DataSettings />;
  if (section === "advanced") return <AdvancedSettings state={state} />;
  return providers;
}
