import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Check } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import { CV_TEMPLATES, type CvTemplate } from "@applycalm/resume-engine/templates";
import { FOCUS, Icon } from "@applycalm/ui";
import { inEachTemplate, templateWords } from "./templates.ts";
import { useCorner } from "./use-picture.ts";

/** Parts a card's name from its note where the two are read as one text. */
const SPACE = " ";

/** The width of the element it watches in the screen's own pixels, which its density changes too. */
function useScreenWidth(): readonly [number | undefined, (of: HTMLElement | null) => () => void] {
  const [width, setWidth] = useState<number | undefined>(undefined);
  const watch = useCallback((of: HTMLElement | null) => {
    const sizes = new ResizeObserver(([entry]) => {
      const inline = entry?.contentBoxSize[0]?.inlineSize ?? 0;
      if (inline > 0) setWidth(Math.round(inline * devicePixelRatio));
    });
    // This box also changes when the window moves to a screen of another density.
    if (of !== null) sizes.observe(of, { box: "device-pixel-content-box" });
    return () => sizes.disconnect();
  }, []);
  return [width, watch];
}

/**
 * The top corner of the CV's first page, on the same paper as its sheet. Half the page's width
 * fills the card, so its lines show. Its card names the template.
 */
function Head({ printable }: { readonly printable: PrintableCv }) {
  const { t } = useTranslation();
  const [decoded, setDecoded] = useState<PrintableCv | undefined>(undefined);
  const [width, watch] = useScreenWidth();
  const drawn = useCorner(printable, width);
  const shown = drawn?.of === printable ? drawn : undefined;
  const busy = shown === undefined || ("picture" in shown && decoded !== printable);
  return (
    <span
      ref={watch}
      data-paper=""
      aria-busy={busy}
      className="block aspect-square overflow-hidden rounded-chip bg-paper shadow-sheet"
    >
      {shown === undefined ? null : "picture" in shown ? (
        <img
          src={shown.picture}
          alt=""
          onLoad={() => setDecoded(printable)}
          className="block size-full"
        />
      ) : (
        <span className="block p-3 text-small text-ink-muted">{t("cvs.sheetFailed")}</span>
      )}
    </span>
  );
}

interface TemplateCardProps {
  readonly template: CvTemplate;
  readonly printable: PrintableCv;
}

/** One template: the CV in it, its name, marked when it is the one chosen, and what sets it apart. */
function TemplateCard({ template, printable }: TemplateCardProps) {
  const { t } = useTranslation();
  const words = templateWords(t)[template];
  return (
    <label className="flex min-w-0 cursor-pointer">
      <Radio.Root
        value={template}
        className={`flex min-w-0 flex-1 cursor-pointer flex-col gap-2 rounded-card border border-line-strong bg-raised p-2 text-start hover:bg-sunken data-checked:border-accent data-checked:bg-accent-soft ${FOCUS}`}
      >
        <Head printable={printable} />
        <span className="flex flex-col">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-body font-medium">{words.name}</span>
            <Radio.Indicator className="shrink-0 text-accent-ink">
              <Icon icon={Check} />
            </Radio.Indicator>
          </span>
          {SPACE}
          <span className="text-small text-ink-muted">{words.note}</span>
        </span>
      </Radio.Root>
    </label>
  );
}

interface TemplatePickerProps {
  /** The person's own CV, which every card shows in its template. */
  readonly printable: PrintableCv;
  readonly chosen: CvTemplate;
  readonly choose: (template: CvTemplate) => void;
}

/** Every template side by side, each with the person's own CV in it (DESIGN.md, The CVs page). */
export function TemplatePicker({ printable, chosen, choose }: TemplatePickerProps) {
  const { t } = useTranslation();
  const each = inEachTemplate(printable);
  return (
    <RadioGroup<CvTemplate>
      aria-label={t("cvs.template")}
      value={chosen}
      onValueChange={(next) => choose(next)}
      className="grid grid-cols-3 gap-3"
    >
      {CV_TEMPLATES.map((template) => (
        <TemplateCard key={template} template={template} printable={each[template]} />
      ))}
    </RadioGroup>
  );
}
