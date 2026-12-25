import { FOCUS, Icon } from "@applycalm/ui";
import { GitFork } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Family } from "../../shared/forks.ts";
import { isolated } from "../format.ts";
import { originOf } from "../workspace/live-forks.ts";

/**
 * The application a fork came from, over the header's title, which opens it, as T3 Code's header
 * names the thread one was forked from. Nothing stands there for any other application.
 */
export function ForkCrumb({ id, forks }: { readonly id: string; readonly forks: Family }) {
  const { t } = useTranslation();
  const origin = originOf(forks, id, t("start.newApplication"));
  if (origin === undefined) return null;
  const words = t("fork.of", { name: isolated(origin.name) });
  return (
    <nav data-part="fork-crumb" aria-label={t("fork.from")} className="flex min-w-0">
      <a
        href={origin.href}
        title={words}
        className={`-ms-1 flex h-6 min-w-0 items-center gap-1 rounded-control px-1 text-small text-ink-muted hover:text-ink ${FOCUS}`}
      >
        <Icon icon={GitFork} />
        <span className="truncate">{words}</span>
      </a>
    </nav>
  );
}
