import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";

interface RowProps {
  readonly value: "own" | "made";
  readonly name: string;
  readonly children: ReactNode;
}

function Row({ value, name, children }: RowProps) {
  return (
    <Radio.Root
      value={value}
      className={`group flex cursor-pointer items-center gap-3 rounded-control border border-line px-3 py-2 text-start data-checked:border-accent data-checked:bg-accent-soft data-disabled:cursor-default ${FOCUS}`}
    >
      <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong group-data-checked:border-accent">
        <Radio.Indicator className="size-2 rounded-full bg-accent" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium">{name}</span>
        <span className="text-small wrap-anywhere text-ink-muted">{children}</span>
      </span>
    </Radio.Root>
  );
}

interface SentFilePickProps {
  /** The person's own file, by the name they gave it. */
  readonly file: { readonly name: string; readonly hasText: boolean };
  /** Whether employers get that file, and not ApplyCalm's PDF. */
  readonly own: boolean;
  readonly choose: (own: boolean) => void;
  readonly label: string;
  /** What ApplyCalm's PDF is made of where the choice stands. */
  readonly madeNote: string;
  readonly disabled?: boolean;
}

/** Which file of a CV goes to employers, on the CV's page and in an application's CV step. */
export function SentFilePick({ file, own, choose, label, madeNote, disabled }: SentFilePickProps) {
  const { t } = useTranslation();
  return (
    <>
      <RadioGroup<"own" | "made">
        aria-label={label}
        value={own ? "own" : "made"}
        onValueChange={(next) => choose(next === "own")}
        disabled={disabled === true}
        className="flex flex-col gap-1"
      >
        <Row value="own" name={t("sentFile.own")}>
          <bdi>{file.name}</bdi>
        </Row>
        <Row value="made" name={t("sentFile.made")}>
          {madeNote}
        </Row>
      </RadioGroup>
      {file.hasText ? null : (
        <p className="flex gap-2 text-small">
          <Icon icon={TriangleAlert} className="mt-0.5 text-attention" />
          <span className="min-w-0 text-pretty">{t("sentFile.noText")}</span>
        </p>
      )}
    </>
  );
}
