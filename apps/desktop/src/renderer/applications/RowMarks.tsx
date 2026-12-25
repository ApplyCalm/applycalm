import { Icon } from "@applycalm/ui";
import { GitFork } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Listed } from "../preview/model.ts";
import { closedBeforeApplying } from "./closed-posting.ts";
import { PostingMark } from "./PostingMark.tsx";

/** "Fork", muted, which tells a row from the one of the same job that it came from. */
function ForkMark() {
  const { t } = useTranslation();
  return (
    <span data-fork="" className="flex shrink-0 items-center gap-1 text-small text-ink-muted">
      <Icon icon={GitFork} />
      {t("fork.mark")}
    </span>
  );
}

interface RowMark {
  readonly key: string;
  readonly node: ReactNode;
}

/** What a row says of the application itself, after its company, place and route. */
export function rowMarks(application: Listed): readonly RowMark[] {
  const marks: RowMark[] = [];
  if (application.cameFrom !== undefined) marks.push({ key: "fork", node: <ForkMark /> });
  if (closedBeforeApplying(application)) marks.push({ key: "closed", node: <PostingMark /> });
  return marks;
}
