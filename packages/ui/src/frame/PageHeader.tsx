import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { FOCUS } from "../Button.tsx";
import { CutText } from "../CutText.tsx";
import { Icon } from "../Icon.tsx";
import { SidebarButton } from "./Frame.tsx";

interface PageHeaderProps {
  readonly title: string;
  /** The page this one belongs to, shown before the title as a way back. */
  readonly parent?: { readonly name: string; readonly href: string };
  /** The page's one main action. */
  readonly children?: ReactNode;
}

/**
 * The header of a page in the frame: the sidebar button, the title and the main action. The title
 * takes the focus from something over the page that closed.
 */
export function PageHeader({ title, parent, children }: PageHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
      <SidebarButton />
      {parent === undefined ? null : (
        <>
          <a
            href={parent.href}
            className={`max-w-1/2 shrink-0 rounded-control text-heading text-ink-muted hover:text-ink ${FOCUS}`}
          >
            <CutText text={parent.name} className="block" />
          </a>
          <Icon icon={ChevronRight} pointing className="text-ink-muted" />
        </>
      )}
      <h1 tabIndex={-1} className="min-w-0 flex-1 text-heading font-medium outline-none">
        <CutText text={title} className="block" />
      </h1>
      {children}
    </header>
  );
}
