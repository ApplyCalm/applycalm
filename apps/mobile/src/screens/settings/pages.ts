// The pages Settings opens, in whichever stack it stands.
import type { TFunction } from "i18next";
import { ComputerPage } from "./ComputerPage.tsx";
import { HelpPage } from "./HelpPage.tsx";
import { KeepsPage } from "./KeepsPage.tsx";
import { LanguagePage } from "./LanguagePage.tsx";

export const settingsPages = (t: TFunction) =>
  [
    {
      name: "computer",
      component: ComputerPage,
      options: { title: t("settings.computer") },
    },
    {
      name: "language",
      component: LanguagePage,
      options: { title: t("settings.language") },
    },
    { name: "keeps", component: KeepsPage, options: { title: t("settings.keeps") } },
    { name: "help", component: HelpPage, options: { title: t("settings.help") } },
  ] as const;
