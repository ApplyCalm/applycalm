import { Menu } from "@base-ui/react/menu";
import { Check, ChevronsUpDown, UserRound } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { FOCUS } from "../Button.tsx";
import { Icon } from "../Icon.tsx";

/** A group of the menu with one current choice, such as the language. */
interface MenuGroup {
  readonly label: string;
  readonly value: string;
  readonly choices: readonly { readonly value: string; readonly label: string }[];
  /** Gets the chosen value as the menu gives it, so the caller parses it with its schema. */
  readonly onChange: (value: unknown) => void;
}

interface PersonMenuProps {
  /** The first letter of the person's name, or undefined before they have a profile. */
  readonly initial: string | undefined;
  readonly name: string;
  readonly groups: readonly MenuGroup[];
}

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
export function PersonMenu({ initial, name, groups }: PersonMenuProps) {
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
          {initial ?? <Icon icon={UserRound} />}
        </span>
        <span className="flex-1 text-start">{name}</span>
        <Icon icon={ChevronsUpDown} className="text-ink-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="top" align="start" className="z-30">
          <Menu.Popup className="mb-1 w-(--anchor-width) rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
            {groups.map((group, index) => (
              <Fragment key={group.label}>
                {index === 0 ? null : <Menu.Separator className="my-1 h-px bg-line" />}
                <Menu.Group>
                  <Menu.GroupLabel className={GROUP_LABEL}>{group.label}</Menu.GroupLabel>
                  <Menu.RadioGroup
                    value={group.value}
                    onValueChange={(value: unknown) => group.onChange(value)}
                  >
                    {group.choices.map((choice) => (
                      <Choice key={choice.value} value={choice.value}>
                        {choice.label}
                      </Choice>
                    ))}
                  </Menu.RadioGroup>
                </Menu.Group>
              </Fragment>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
