// Where a copy's feed begins, a quiet line that opens the application it came from, and the line of
// that one's own feed that opens the copy, as T3 Code's "Forked from conversation" and "Conversation
// fork" rows do (V2LifecycleRow.tsx).
import { GitFork } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";
import type { CopyMadeItem, ForkedItem, Relative } from "./fork-item.ts";
import { When } from "./When.tsx";

interface LineProps {
  readonly part: string;
  readonly at: Date;
  readonly children: ReactNode;
}

const Line = ({ part, at, children }: LineProps) => (
  <p data-part={part} className="flex items-baseline gap-2 text-small text-ink-muted">
    <When at={at} />
    <Icon icon={GitFork} className="mt-0.5 self-start" />
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">{children}</span>
  </p>
);

const Opens = ({ name, href }: Relative) => (
  <a
    href={href}
    className={`min-w-0 rounded-control text-ink underline underline-offset-2 wrap-anywhere ${FOCUS}`}
  >
    <bdi>{name}</bdi>
  </a>
);

export function Forked({ item: { at, from } }: { readonly item: ForkedItem }) {
  const { t } = useTranslation();
  return (
    <Line part="forked" at={at}>
      {from === undefined ? (
        <span>{t("fork.fromDeleted")}</span>
      ) : (
        <>
          <span>{t("fork.from")}</span>
          <Opens {...from} />
        </>
      )}
      <span className="basis-full">{t("fork.ownYes")}</span>
    </Line>
  );
}

export function CopyMade({ item: { at, to } }: { readonly item: CopyMadeItem }) {
  const { t } = useTranslation();
  return (
    <Line part="copy-made" at={at}>
      <span>{t("fork.made")}</span>
      <Opens {...to} />
    </Line>
  );
}
