import { Menu } from "@base-ui/react/menu";
import { Schema } from "effect";
import { Check, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppearanceSchema, LanguageSchema } from "../../shared/settings.ts";
import { PERSON } from "../preview/data/index.ts";
import { FOCUS } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { SettingsState } from "../use-settings.ts";

const isLanguage = Schema.is(LanguageSchema);
const isAppearance = Schema.is(AppearanceSchema);

const GROUP_LABEL = "px-2 pt-2 pb-1 text-small text-ink-muted";

function Choice({ value, children }: { readonly value: string; readonly children: ReactNode }) {
  return (
    <Menu.RadioItem
      value={value}
      className="flex h-8 cursor-default items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-sunken"
    >
      <span className="size-4 shrink-0">
        <Menu.RadioItemIndicator>
          <Icon icon={Check} />
        </Menu.RadioItemIndicator>
      </span>
      {children}
    </Menu.RadioItem>
  );
}

/** The person's menu at the foot of the sidebar: the language and the appearance (DESIGN.md). */
export function PersonMenu({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const { settings, choose } = state;
  return (
    <Menu.Root>
      <Menu.Trigger
        data-part="person"
        className={`flex h-10 w-full items-center gap-2 rounded-control px-2 text-body hover:bg-line ${FOCUS}`}
      >
        <span
          aria-hidden="true"
          className="grid size-6 place-items-center rounded-full bg-accent-soft text-meta font-medium text-accent-ink"
        >
          {PERSON.initial}
        </span>
        <span className="flex-1 text-start">{PERSON.first}</span>
        <Icon icon={ChevronsUpDown} className="text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" className="z-30">
          <Menu.Popup className="mb-1 w-(--anchor-width) rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
            <Menu.Group>
              <Menu.GroupLabel className={GROUP_LABEL}>
                {t("settings.language.label")}
              </Menu.GroupLabel>
              <Menu.RadioGroup
                value={settings.language}
                onValueChange={(value: unknown) => {
                  if (isLanguage(value)) choose({ language: value });
                }}
              >
                <Choice value="en">{t("settings.language.en")}</Choice>
                <Choice value="ar">{t("settings.language.ar")}</Choice>
              </Menu.RadioGroup>
            </Menu.Group>
            <Menu.Separator className="my-1 h-px bg-line" />
            <Menu.Group>
              <Menu.GroupLabel className={GROUP_LABEL}>
                {t("settings.appearance.label")}
              </Menu.GroupLabel>
              <Menu.RadioGroup
                value={settings.appearance}
                onValueChange={(value: unknown) => {
                  if (isAppearance(value)) choose({ appearance: value });
                }}
              >
                <Choice value="light">{t("settings.appearance.light")}</Choice>
                <Choice value="dark">{t("settings.appearance.dark")}</Choice>
                <Choice value="system">{t("settings.appearance.system")}</Choice>
              </Menu.RadioGroup>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
