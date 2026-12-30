import type { TFunction } from "i18next";
import {
  Bot,
  ChartColumn,
  Globe,
  HardDrive,
  Info,
  Keyboard,
  Plug,
  Settings2,
  Smartphone,
  Wrench,
} from "lucide-react";
import type { NavigationItem } from "@applycalm/ui";

/** Settings' sections, in the order its list shows them. Providers comes first, as it opens. */
export const SECTIONS = [
  "providers",
  "usage",
  "general",
  "shortcuts",
  "browser",
  "phones",
  "outside",
  "data",
  "advanced",
  "about",
] as const;
export type Section = (typeof SECTIONS)[number];

/** Whether an address opens Settings, as "settings" and "settings/general" do. */
export const isSettings = (route: string): boolean =>
  route === "settings" || route.startsWith("settings/");

const OWN_ADDRESS: readonly Section[] = SECTIONS.filter((section) => section !== "providers");

/**
 * The section an address shows, by the part after "settings": "settings/general" shows General.
 * "settings" alone and a provider's address, such as "settings/claude", show Providers.
 */
export function sectionInRoute(route: string): Section {
  const parts = route.split("/");
  const named = parts[parts.indexOf("settings") + 1];
  return OWN_ADDRESS.find((section) => section === named) ?? "providers";
}

/** Each section's icon and its hue, which no neighbour has. */
const LOOK: Readonly<Record<Section, Pick<NavigationItem, "icon" | "hue">>> = {
  providers: { icon: Bot, hue: "indigo" },
  usage: { icon: ChartColumn, hue: "teal" },
  general: { icon: Settings2, hue: "copper" },
  shortcuts: { icon: Keyboard, hue: "green" },
  browser: { icon: Globe, hue: "sky" },
  phones: { icon: Smartphone, hue: "copper" },
  outside: { icon: Plug, hue: "indigo" },
  data: { icon: HardDrive, hue: "teal" },
  advanced: { icon: Wrench, hue: "pink" },
  about: { icon: Info, hue: "sky" },
};

/** The list of sections, each with its icon, name and address under `base`. */
export function sectionItems(t: TFunction, base: string): NavigationItem[] {
  const names: Readonly<Record<Section, string>> = {
    providers: t("settings.providers.title"),
    usage: t("usage.title"),
    general: t("settings.general.title"),
    shortcuts: t("settings.shortcuts.title"),
    browser: t("settings.browser.title"),
    phones: t("settings.phones.title"),
    outside: t("settings.outside.title"),
    data: t("settings.data.nav"),
    advanced: t("settings.advanced.title"),
    about: t("settings.about.nav"),
  };
  return SECTIONS.map((id) => ({
    id,
    ...LOOK[id],
    href: id === "providers" ? `${base}settings` : `${base}settings/${id}`,
    name: names[id],
  }));
}
