// The message box's "/" menu, over the box and as wide as it, as T3 Code's ComposerCommandMenu.
// The field keeps the focus and names the highlighted command to a screen reader.
import { Eraser } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import { type Command, COMMAND_LIST, commandId, type SlashMenu } from "./use-slash-menu.ts";

const POPUP =
  "absolute inset-x-0 bottom-full z-40 mb-1 rounded-card border border-line bg-raised p-1 text-ink shadow-menu";
const ITEM =
  "group flex min-h-9 cursor-pointer items-baseline gap-2 rounded-control px-2 py-1.5 text-body aria-selected:bg-accent-soft aria-selected:text-accent-ink";

interface OptionProps {
  readonly command: Command;
  readonly menu: SlashMenu;
}

function Option({ command, menu }: OptionProps) {
  const typed = `/${command.name}`;
  return (
    <div
      role="option"
      id={commandId(command)}
      aria-selected={command === menu.active}
      className={ITEM}
      onPointerMove={() => menu.point(command)}
      onClick={() => menu.pick(command)}
    >
      <Icon icon={Eraser} className="mt-0.5 self-start" />
      <bdi dir="ltr" className="font-medium">
        {typed}
      </bdi>
      <span className="min-w-0 text-small text-ink-muted group-aria-selected:text-accent-ink">
        {command.about}
      </span>
    </div>
  );
}

export function CommandMenu({ menu }: { readonly menu: SlashMenu }) {
  const { t } = useTranslation();
  const { open, options, none } = menu;
  const says = open && options.length === 0;
  return (
    <>
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <p aria-live="polite" className="sr-only">
        {says ? none : null}
      </p>
      {open ? (
        // A press here leaves the keys with the field.
        <div data-part="commands" className={POPUP} onMouseDown={(event) => event.preventDefault()}>
          {says ? (
            <p aria-hidden className="px-2 py-1.5 text-small text-ink-muted">
              {none}
            </p>
          ) : (
            <div role="listbox" id={COMMAND_LIST} aria-label={t("composer.commands")}>
              {options.map((command) => (
                <Option key={command.name} command={command} menu={menu} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
