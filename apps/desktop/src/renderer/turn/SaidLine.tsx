// One line of what came of an answer on Your turn, with what the person can do about it, if anything.
import { Icon } from "@applycalm/ui";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface SaidLineProps {
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly words: string;
  readonly children?: ReactNode;
}

export function SaidLine({ icon, tone, words, children }: SaidLineProps) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
      <p className="flex min-w-0 flex-1 basis-60 items-start gap-2 text-body">
        <Icon icon={icon} className={`mt-1 ${tone}`} />
        <span className="min-w-0 text-pretty wrap-anywhere">{words}</span>
      </p>
      {children}
    </div>
  );
}
