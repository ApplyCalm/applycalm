// The message box's "/" menu.
import { Bot, Eraser, MessageSquareText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import { MenuPopup } from "./ComposerMenu.tsx";
import type { SlashMenu } from "./use-slash-menu.ts";

const ICONS = {
  model: Bot,
  clear: Eraser,
  side: MessageSquareText,
  btw: MessageSquareText,
} as const;

export function CommandMenu({ menu }: { readonly menu: SlashMenu }) {
  const { t } = useTranslation();
  return (
    <MenuPopup
      menu={menu}
      part="commands"
      label={t("composer.commands")}
      none={menu.none}
      align="items-baseline"
    >
      {({ name, typed, about }) => (
        <>
          <Icon icon={ICONS[name]} className="mt-0.5 self-start" />
          <span className="min-w-14 shrink-0 font-medium">
            <bdi dir="ltr">{typed}</bdi>
          </span>
          <span className="min-w-0 text-small text-ink-muted">{about}</span>
        </>
      )}
    </MenuPopup>
  );
}
