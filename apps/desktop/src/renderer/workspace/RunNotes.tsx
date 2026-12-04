import {
  Ban,
  CircleAlert,
  CirclePause,
  Globe,
  Hand,
  RotateCcw,
  Search,
  Send,
  Square,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FeedItem, RunEnd } from "../preview/model.ts";
import { Button, Icon, TextField } from "@applycalm/ui";
import { CARD, HEADING } from "./Cards.tsx";
import { useRunActions } from "./run-actions.ts";
import { When } from "./When.tsx";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;

/**
 * The run ended before its work was done: why, what to do, and Try again, as the owner chose on
 * 2026-12-02. Codex's reasons take CV import's approved words.
 */
export function RunEnded({ item }: { readonly item: Item<"ended"> }) {
  const { t } = useTranslation();
  const { version } = item;
  // Each reason's words by its whole key, so every message is found where it is used.
  const words: Record<RunEnd, string> = {
    codexMissing: t("run.ended.codexMissing", { version }),
    codexVersion: t("run.ended.codexVersion", { version }),
    signedOut: t("run.ended.signedOut"),
    serverName: t("run.ended.serverName"),
    stopped: t("run.ended.stopped"),
    byPerson: t("run.ended.byPerson"),
    noCv: t("run.ended.noCv"),
    tookControl: t("run.ended.tookControl"),
  };
  // The person's own Stop or Take control is no fault, so its mark is quiet.
  const byPerson = item.reason === "byPerson" || item.reason === "tookControl";
  const mark = item.reason === "tookControl" ? Hand : byPerson ? Square : CircleAlert;
  const actions = useRunActions();
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.at} />
        <Icon
          icon={mark}
          className={`mt-0.5 self-start ${byPerson ? "text-ink-muted" : "text-attention"}`}
        />
        <span>{words[item.reason]}</span>
      </p>
      {/* The person who took control goes on with Hand back, beside the driving mark. */}
      {item.reason === "tookControl" ? null : (
        <Button icon={RotateCcw} onClick={actions?.tryAgain}>
          {t("run.tryAgain")}
        </Button>
      )}
    </div>
  );
}

/**
 * The person's Codex sends its runs to another provider. ApplyCalm asks once before the first run,
 * and the answer serves CV import too, as the owner chose on 2026-12-02 (ARCHITECTURE §3.3).
 */
export function ProviderCard({ item }: { readonly item: Item<"provider"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  return (
    <article className={CARD}>
      <h2 className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={Globe} className="text-attention" />
        {t("import.providerTitle")}
      </h2>
      <p className="mt-2 text-body">{t("run.providerAsk", { provider: item.provider })}</p>
      <p className="mt-1 text-small text-ink-muted">{t("import.providerOnce")}</p>
      <div className="mt-4">
        <Button kind="main" onClick={actions?.sendToProvider}>
          {t("import.providerYes")}
        </Button>
      </div>
    </article>
  );
}

/**
 * The job link is on a restricted site, which the agent never opens (PRD §6.2). No run starts, and
 * the card asks for the company and role to look for, as the owner chose on 2026-12-02.
 */
export function RestrictedCard({
  item,
  live = false,
}: {
  readonly item: Item<"restricted">;
  /** The live page, where Find the job waits for web search. */
  readonly live?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <article className={CARD}>
      <h2 className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={Ban} className="text-ink-muted" />
        {t("run.restricted.title", { site: item.site })}
      </h2>
      <p className="mt-2 text-body">{t("run.restricted.body", { site: item.site })}</p>
      <div className="mt-4 flex flex-col gap-3">
        <TextField label={t("job.company")} name="company" defaultValue="" />
        <TextField label={t("job.role")} name="role" defaultValue="" />
      </div>
      <div className="mt-4">
        {/* Off until a run can start from a company and role (PROGRESS, Next 41). */}
        <Button kind="main" icon={Search} disabled={live}>
          {t("run.restricted.find")}
        </Button>
      </div>
    </article>
  );
}

/**
 * A form a page sent with no press of the person's, which ApplyCalm held, so the tab is theirs.
 * Send it sends that same form once, as the owner chose on 2026-12-04 (ARCHITECTURE §4.4).
 */
export function HeldForm({ item }: { readonly item: Item<"held"> }) {
  const { t } = useTranslation();
  const actions = useRunActions();
  if (item.sent !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.sent} />
        <Icon icon={Send} pointing className="mt-0.5 self-start text-ink-muted" />
        <span>{t("feed.heldSent", { site: item.site })}</span>
      </p>
    );
  if (item.notSent !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.notSent} />
        <Icon icon={Ban} className="mt-0.5 self-start text-ink-muted" />
        <span>{t("feed.heldNotSent", { site: item.site })}</span>
      </p>
    );
  if (item.noAnswer !== undefined)
    return (
      <p className="flex items-baseline gap-2 text-small">
        <When at={item.noAnswer} />
        <Icon icon={CircleAlert} className="mt-0.5 self-start text-attention" />
        <span>{t("feed.heldNoAnswer", { site: item.site })}</span>
      </p>
    );
  return (
    <article className={CARD}>
      <h2 className={`flex items-center gap-2 ${HEADING}`}>
        <Icon icon={CirclePause} className="text-attention" />
        <span>{t("feed.held", { site: item.site })}</span>
      </h2>
      <p className="mt-2 text-body">{t("feed.heldBody")}</p>
      <p className="mt-1 text-small text-ink-muted">{t("feed.heldAsThen")}</p>
      <div className="mt-4">
        <Button icon={Send} pointing onClick={() => actions?.sendHeldForm(item.form)}>
          {t("feed.sendIt")}
        </Button>
      </div>
    </article>
  );
}
