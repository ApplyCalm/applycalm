// What every step of the set-up is made of: its heading, its content and its buttons.
import { type ReactNode, type RefObject, createContext, use } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";

/** The heading of the step that shows, which takes the focus when the person moves to the step. */
export const StepHeadingContext = createContext<RefObject<HTMLHeadingElement | null> | undefined>(
  undefined,
);

export function StepHeading({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2
        ref={use(StepHeadingContext)}
        tabIndex={-1}
        className="text-heading font-medium outline-none"
      >
        {title}
      </h2>
      <p className="text-body text-ink-muted">{children}</p>
    </div>
  );
}

/** What the step says on a line over its buttons, such as that a choice was not saved. */
export const StepNoteContext = createContext<ReactNode>(null);

interface StepActionsProps {
  /** The step's main action, once there is one to take. */
  readonly children?: ReactNode;
  readonly onSkip?: (() => void) | undefined;
}

/**
 * The step's main action, at the start edge, and the way past the step. They follow the content and
 * stay at the foot of the view while it scrolls, down to the end of the page's own space under it.
 */
export function StepActions({ children, onSkip }: StepActionsProps) {
  const { t } = useTranslation();
  return (
    <div
      data-part="setup-actions"
      className="sticky bottom-0 -mb-6 flex flex-wrap items-center gap-2 border-t border-line bg-surface py-4"
    >
      {use(StepNoteContext)}
      {children}
      {onSkip === undefined ? null : (
        <Button kind={children ? "plain" : "quiet"} onClick={onSkip}>
          {t("setup.skip")}
        </Button>
      )}
    </div>
  );
}
