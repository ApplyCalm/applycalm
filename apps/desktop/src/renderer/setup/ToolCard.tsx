import { ChevronDown } from "lucide-react";
import { type ReactNode, useId } from "react";
import { FOCUS, Icon } from "@applycalm/ui";
import { StatusLine } from "../settings/providers/ProvidersPanel.tsx";
import type { AiState, AiTool } from "./ai-tools.ts";
import { ToolNotes } from "./ToolSetup.tsx";

interface ToolCardProps {
  readonly tool: AiTool;
  readonly title: string;
  readonly text: string;
  /** Shown for a program that is on this computer, and for one the person got ready here. */
  readonly state?: AiState | undefined;
  readonly open: boolean;
  readonly onOpen: () => void;
  /** The steps that get it ready, drawn while the card is open. */
  readonly children: ReactNode;
}

/** One AI to choose. The open one shows what to know about it, and its install and sign-in. */
export function ToolCard({ tool, title, text, state, open, onOpen, children }: ToolCardProps) {
  const body = useId();
  return (
    <li
      data-part="ai-card"
      data-tool={tool}
      data-open={open ? "" : undefined}
      className="rounded-card border border-line bg-raised data-open:border-accent"
    >
      <h4>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? body : undefined}
          onClick={onOpen}
          className={`flex w-full items-center gap-3 rounded-card px-4 py-3 text-start ${FOCUS}`}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-body font-medium text-ink">{title}</span>
            <span className="text-small font-normal text-ink-muted">{text}</span>
          </span>
          {state === undefined ? null : (
            <span className="shrink-0">
              <StatusLine status={state} />
            </span>
          )}
          <Icon icon={ChevronDown} className={`text-ink-muted ${open ? "rotate-180" : ""}`} />
        </button>
      </h4>
      {open ? (
        <div id={body} className="flex flex-col divide-y divide-line border-t border-line">
          <ToolNotes tool={tool} />
          {children}
        </div>
      ) : null}
    </li>
  );
}
