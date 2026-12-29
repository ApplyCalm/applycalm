// The words of a search in a field, to change them and search the web again.
import { Button, FOCUS, inputDirection } from "@applycalm/ui";
import { Search } from "lucide-react";
import { use, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { type Look, WISH_MAX } from "../../shared/find-jobs.ts";
import type { Settings } from "../../shared/settings.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { linesOf, wishesIn } from "./changed-words.ts";
import { searchesWeb } from "./can-search.ts";
import { FindHereContext } from "./find-here.ts";
import { SearchNote } from "./SearchNote.tsx";
import type { WebSearch } from "./use-web-search.ts";

const focused = (field: HTMLTextAreaElement | null) => field?.focus();

interface ChangeWordsProps {
  readonly look: Look;
  readonly web: WebSearch;
  /** Which AI gets the words. */
  readonly settings: Settings;
  readonly onClose: () => void;
}

/** Off with the reason while a listed page opens, as one press is at work at a time. */
function SendWords({ first, ready }: { readonly first: boolean; readonly ready: boolean }) {
  const { t } = useTranslation();
  const opens = use(FindHereContext)?.pressing === true;
  return (
    <Button
      type="submit"
      kind="main"
      size="small"
      icon={Search}
      title={opens ? t("findPages.waitsOpening") : undefined}
      disabled={!ready || opens}
    >
      {first ? t("findAgain.web") : t("findPages.again")}
    </Button>
  );
}

export function ChangeWords({ look, web, settings, onClose }: ChangeWordsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const id = useId();
  const [draft, setDraft] = useState(linesOf(look.wishes));
  const wishes = wishesIn(draft, look.wishes);
  const trouble =
    wishes === "most"
      ? t("findJobs.most")
      : wishes === "tooLong"
        ? t("findJobs.tooLong", { max: count(WISH_MAX, locale) })
        : undefined;
  const ready =
    searchesWeb(settings) && typeof wishes !== "string" && wishes.length > 0 && !web.asking;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (typeof wishes === "string" || !ready) return;
        // The words stay to be sent once more when the search did not start.
        void web.ask({ search: look.id, wishes }).then((began) => began && onClose());
      }}
    >
      <label htmlFor={id} className="text-body font-medium">
        {t("findJobs.ask")}
      </label>
      <textarea
        id={id}
        // The person pressed Change the words to write here.
        ref={focused}
        dir={inputDirection(draft)}
        rows={4}
        aria-describedby={`${id}-hint`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className={`w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-body text-ink ${FOCUS}`}
      />
      <p id={`${id}-hint`} className="text-small text-ink-muted">
        {t("findPages.changeHint")}
      </p>
      <p role="alert" className="text-small text-danger empty:hidden">
        {trouble}
      </p>
      <div className="flex flex-wrap gap-2">
        <SendWords first={look.wishes.length === 0} ready={ready} />
        <Button size="small" onClick={onClose}>
          {t("findJobs.start.cancel")}
        </Button>
      </div>
      <SearchNote settings={settings} />
    </form>
  );
}
