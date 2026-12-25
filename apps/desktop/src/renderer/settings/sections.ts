import type { TFunction } from "i18next";
import {
  Bot,
  ChartColumn,
  Globe,
  HardDrive,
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

/** The list of sections, each with its icon, name and address under `base`. */
export function sectionItems(t: TFunction, base: string): NavigationItem[] {
  return [
    { id: "providers", icon: Bot, href: `${base}settings`, name: t("settings.providers.title") },
    { id: "usage", icon: ChartColumn, href: `${base}settings/usage`, name: t("usage.title") },
    {
      id: "general",
      icon: Settings2,
      href: `${base}settings/general`,
      name: t("settings.general.title"),
    },
    {
      id: "shortcuts",
      icon: Keyboard,
      href: `${base}settings/shortcuts`,
      name: t("settings.shortcuts.title"),
    },
    {
      id: "browser",
      icon: Globe,
      href: `${base}settings/browser`,
      name: t("settings.browser.title"),
    },
    {
      id: "phones",
      icon: Smartphone,
      href: `${base}settings/phones`,
      name: t("settings.phones.title"),
    },
    {
      id: "outside",
      icon: Plug,
      href: `${base}settings/outside`,
      name: t("settings.outside.title"),
    },
    { id: "data", icon: HardDrive, href: `${base}settings/data`, name: t("settings.data.nav") },
    {
      id: "advanced",
      icon: Wrench,
      href: `${base}settings/advanced`,
      name: t("settings.advanced.title"),
    },
  ];
}
