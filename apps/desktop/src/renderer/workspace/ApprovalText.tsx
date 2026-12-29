// What the agent asks to run or reach, as it will run, built as T3 Code's ApprovalText.tsx is:
// characters a screen would not draw show by name, a long text shows its start and its end, and a
// note says when a box holds more than it shows.
import { FOCUS } from "@applycalm/ui";
import { type ReactNode, use, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ShownRoom } from "./approval-shown.ts";
import { LONG, shownText, type TextPart } from "./approval-text.ts";

function Parts({ parts }: { readonly parts: readonly TextPart[] }) {
  return parts.map((part, index) =>
    part.named ? (
      <bdi key={index} className="mx-0.5 font-medium text-attention">
        {part.text}
      </bdi>
    ) : (
      part.text
    ),
  );
}

interface BoxProps {
  readonly label: string;
  /** Left out for rows, which run with the page. */
  readonly dir?: "ltr" | "auto";
  /** Opens on its last line, as the end is what the box is for. */
  readonly fromEnd?: boolean;
  /** Twice as tall, for the list that is the whole of a card. */
  readonly tall?: boolean;
  readonly children: ReactNode;
}

/** Where the lines of a box that are out of sight stand. */
type Beyond = "above" | "below" | "both";

function beyondIn({ scrollTop, scrollHeight, clientHeight }: HTMLElement): Beyond | undefined {
  const above = scrollTop > 1;
  const below = scrollHeight - scrollTop - clientHeight > 1;
  if (above && below) return "both";
  if (above) return "above";
  return below ? "below" : undefined;
}

/** A box that scrolls past some lines, so the buttons stay close, and says where the rest is. */
export function ScrollBox({ label, dir, fromEnd = false, tall = false, children }: BoxProps) {
  const { t } = useTranslation();
  const area = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [beyond, setBeyond] = useState<Beyond>();
  useLayoutEffect(() => {
    const box = area.current;
    if (box === null || text.current === null) return undefined;
    // A narrower pane wraps the text again, and the box stays on its last line until it is scrolled.
    let atEnd = fromEnd;
    const scrolled = () => {
      const now = beyondIn(box);
      atEnd = fromEnd && (now === undefined || now === "above");
      setBeyond(now);
    };
    const measure = () => {
      if (atEnd) box.scrollTop = box.scrollHeight;
      setBeyond(beyondIn(box));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);
    // More text in a box that is at its full height changes the size of the text alone.
    sizes.observe(text.current);
    box.addEventListener("scroll", scrolled);
    return () => {
      sizes.disconnect();
      box.removeEventListener("scroll", scrolled);
    };
  }, [fromEnd]);
  const more = {
    above: t("approval.moreAbove"),
    below: t("approval.moreBelow"),
    both: t("approval.moreBoth"),
  };
  return (
    <>
      <div
        ref={area}
        role="region"
        aria-label={label}
        tabIndex={0}
        dir={dir}
        className={`mt-1 ${tall ? "max-h-80" : "max-h-40"} overflow-y-auto rounded-control bg-sunken px-3 py-2 text-small whitespace-pre-wrap wrap-anywhere ${dir === "auto" ? "[text-align:-webkit-match-parent]" : ""} ${FOCUS}`}
      >
        <div ref={text}>{children}</div>
      </div>
      {beyond === undefined ? null : (
        <p className="mt-1 text-small text-attention">{more[beyond]}</p>
      )}
    </>
  );
}

interface TextProps {
  readonly text: string;
  readonly label: string;
  /** A command and its like run left to right. Words run in their own direction. */
  readonly words?: boolean;
  /** Without a box of its own, as inside a list that scrolls. */
  readonly bare?: boolean;
}

/** A command or words of any length, in a box of its own. */
export function LongText({ text, label, words = false, bare = false }: TextProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { long } = use(ShownRoom);
  const { parts, tail, hidden } = useMemo(() => shownText(text, long), [text, long]);
  const dir = words ? "auto" : "ltr";
  // Show more put the rest there. It opens on its end, which can do more than its start says.
  const opened = useMemo(() => hidden === 0 && shownText(text, LONG).hidden > 0, [text, hidden]);
  if (bare)
    return (
      <div
        dir={dir}
        className="border-s-2 border-line-strong ps-3 whitespace-pre-wrap wrap-anywhere"
      >
        <Parts parts={parts} />
        {hidden === 0 ? null : (
          <>
            <p className="text-attention">{t("approval.cut", { number: count(hidden, locale) })}</p>
            <Parts parts={tail} />
          </>
        )}
      </div>
    );
  return (
    <>
      <ScrollBox label={label} dir={dir} fromEnd={opened}>
        <Parts parts={parts} />
      </ScrollBox>
      {hidden === 0 ? null : (
        <>
          <p className="mt-2 text-small text-attention">
            {t("approval.cut", { number: count(hidden, locale) })}
          </p>
          <ScrollBox label={t("approval.end")} dir={dir} fromEnd>
            <Parts parts={tail} />
          </ScrollBox>
        </>
      )}
    </>
  );
}

interface LineProps {
  readonly text: string;
  /** Words run in their own direction. A path, a site or a name of a tool runs left to right. */
  readonly words?: boolean;
}

/** A path, a site, a name or a few words in one line, which wraps. */
export function LineText({ text, words = false }: LineProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { path } = use(ShownRoom);
  const { parts, tail, hidden } = useMemo(() => shownText(text, path, true), [text, path]);
  return (
    <bdi dir={words ? "auto" : "ltr"} className="min-w-0 whitespace-pre-wrap wrap-anywhere">
      <Parts parts={parts} />
      {hidden === 0 ? null : (
        <>
          <bdi className="mx-1 text-attention">
            {t("approval.cutShort", { number: count(hidden, locale) })}
          </bdi>
          <Parts parts={tail} />
        </>
      )}
    </bdi>
  );
}
