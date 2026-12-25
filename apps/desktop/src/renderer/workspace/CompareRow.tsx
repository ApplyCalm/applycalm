// Under the CV card of an application two models tailored a CV for: the way to the two versions side
// by side, or what the other one still lacks.
import { Button, FOCUS } from "@applycalm/ui";
import { Columns2 } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { isolated } from "../format.ts";
import type { ForkCv } from "./fork-item.ts";
import { CompareContext } from "./use-comparison.ts";

export function CompareRow({ compare }: { readonly compare: NonNullable<ForkCv["compare"]> }) {
  const { t } = useTranslation();
  const open = use(CompareContext);
  const { state, other } = compare;
  if (state === "ready")
    return (
      <Button
        size="small"
        icon={Columns2}
        aria-haspopup="dialog"
        className="self-start"
        onClick={open}
      >
        {t("twoModels.compare")}
      </Button>
    );
  const name = isolated(other.name);
  return (
    <p className="flex flex-wrap gap-x-2 text-ink-muted">
      <span>
        {state === "making" ? t("twoModels.making", { name }) : t("twoModels.waiting", { name })}
      </span>
      <a
        href={other.href}
        className={`rounded-control text-ink underline underline-offset-2 ${FOCUS}`}
      >
        {t("twoModels.openOther")}
      </a>
    </p>
  );
}
