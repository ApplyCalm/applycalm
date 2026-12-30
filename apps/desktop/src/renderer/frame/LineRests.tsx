// The AI accounts at their usage limit that applications in the line wait for: whose limit it is,
// when the line goes on, and the way to try that agent before then (T3_FEATURES §2).
import { Button } from "@applycalm/ui";
import { Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { sameLimit } from "../../shared/limits.ts";
import { useFrameData } from "./frame-data.ts";
import { restingAccounts } from "./line-rows.ts";
import { useLineWords } from "./line-words.ts";

interface LineRestsProps {
  readonly className?: string;
  /** The application whose own strip says it already. */
  readonly except?: string | undefined;
}

export function LineRests({ className = "", except }: LineRestsProps) {
  const { t } = useTranslation();
  const { line } = useFrameData();
  const { limit } = useLineWords();
  if (line === undefined) return null;
  const open = line.entries.find(({ application }) => application === except);
  // The strip of one with no room for its page says that alone.
  const said = open?.room ? open.rests?.agent : undefined;
  const accounts = restingAccounts(line).filter(
    ({ rests: { agent } }) => said === undefined || !sameLimit(agent, said),
  );
  return accounts.map(({ id, rests }) => (
    <div
      key={id}
      data-part="line-rests"
      className={`flex flex-col items-start gap-2 text-small text-ink-muted ${className}`}
    >
      <p className="text-pretty wrap-anywhere">{limit(rests)}</p>
      {/* While another one works a try would stop it, which only a row's own Start now says. */}
      {line.running.length === 0 ? (
        <Button size="small" icon={Play} onClick={() => void window.applycalm.startWaiting(id)}>
          {t("line.startFirst")}
        </Button>
      ) : null}
    </div>
  ));
}
