import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Button, SwatchGroup } from "@applycalm/ui";
import type { CodexPlan } from "../../../shared/codex-plan.ts";
import {
  ACCOUNT_COLOURS,
  type AccountColour,
  type AccountLook,
  colourOf,
} from "../../../shared/account-look.ts";
import type { CodexOverview } from "../../../shared/settings-info.ts";
import { colourWords, FILLS } from "../../account-colour.tsx";
import type { CodexView } from "./provider-status.ts";
import { SettingsRow } from "./SettingsRow.tsx";

const planWords = (t: TFunction): Readonly<Record<CodexPlan, string>> => ({
  free: t("settings.providers.plans.free"),
  go: t("settings.providers.plans.go"),
  plus: t("settings.providers.plans.plus"),
  pro: t("settings.providers.plans.pro"),
  proLite: t("settings.providers.plans.proLite"),
  proMax: t("settings.providers.plans.proMax"),
  business: t("settings.providers.plans.business"),
  businessPremium: t("settings.providers.plans.businessPremium"),
  enterprise: t("settings.providers.plans.enterprise"),
  edu: t("settings.providers.plans.edu"),
  other: t("settings.providers.plans.other"),
});

/** What Codex said of the account. Many accounts give no email, no plan or neither. */
function Details({ codex }: { readonly codex: CodexOverview }) {
  const { t } = useTranslation();
  const { details, state } = codex;
  // A check can know the account and fail after it, so no answer is on its way then.
  if (details === undefined && state === "ready")
    return (
      <span className="flex flex-col gap-0.5">
        <span>{t("settings.providers.checking")}</span>
        {/* Keeps the plan's line free, so the rows below stay where they are as the answer comes. */}
        <span aria-hidden className="invisible">
          {t("settings.providers.planLine", { plan: planWords(t).plus })}
        </span>
      </span>
    );
  if (details === undefined) return t("settings.providers.detailsFailed");
  const { email, plan } = details;
  if (email === null && plan === null) return t("settings.providers.detailsNone");
  return (
    <span className="flex flex-col gap-0.5 text-ink">
      {email === null ? null : (
        <span className="break-all">
          <bdi dir="ltr">{email}</bdi>
        </span>
      )}
      {plan === null ? null : (
        <span>{t("settings.providers.planLine", { plan: planWords(t)[plan] })}</span>
      )}
    </span>
  );
}

/** Whether Codex gave neither, or could not be asked, so there is nothing on the page to hide. */
const gaveNone = ({ details, state }: CodexOverview): boolean =>
  details === undefined ? state !== "ready" : details.email === null && details.plan === null;

interface DetailsRowProps {
  readonly codex: CodexView;
  readonly look: AccountLook | undefined;
  readonly onShowDetails: (show: boolean) => void;
  readonly disabled: boolean;
}

/**
 * The email and plan of a ChatGPT sign-in, which ApplyCalm asks Codex for only after the person
 * says so here. An API key has neither, so its page has no such row.
 */
export function DetailsRow({ codex, look, onShowDetails, disabled }: DetailsRowProps) {
  const { t } = useTranslation();
  if (typeof codex === "string" || codex.accountKind !== "chatgpt") return null;
  const shows = look?.showDetails === true;
  const takeBack = gaveNone(codex)
    ? t("settings.providers.detailsStop")
    : t("settings.providers.detailsHide");
  return (
    <SettingsRow
      title={t("settings.providers.accountRow")}
      description={
        <div role="status">
          {shows ? <Details codex={codex} /> : t("settings.providers.detailsAsk")}
        </div>
      }
      control={
        <Button size="small" disabled={disabled} onClick={() => onShowDetails(!shows)}>
          {shows ? takeBack : t("settings.providers.detailsShow")}
        </Button>
      }
      part="account-details"
    />
  );
}

interface ColourRowProps {
  readonly look: AccountLook | undefined;
  readonly onColour: (colour: AccountColour | null) => void;
  readonly disabled: boolean;
}

/** The colour that marks the account in the list here and in the agent's picker. */
export function ColourRow({ look, onColour, disabled }: ColourRowProps) {
  const { t } = useTranslation();
  const words = colourWords(t);
  const colour = colourOf(look);
  const none = t("settings.providers.colourNone");
  return (
    <SettingsRow
      title={t("settings.providers.colourRow")}
      description={t("settings.providers.colourHelp")}
      part="account-colour"
    >
      {/* Each swatch stands in a wider press area, so the first one's mark lines up with the words. */}
      <div className="-ms-2 flex flex-wrap items-center gap-2">
        <SwatchGroup<AccountColour | "none">
          label={t("settings.providers.colourRow")}
          swatches={[
            { value: "none", label: none, fill: undefined },
            ...ACCOUNT_COLOURS.map((value) => ({ value, label: words[value], fill: FILLS[value] })),
          ]}
          value={colour ?? "none"}
          onChange={(next) => onColour(next === "none" ? null : next)}
          disabled={disabled}
        />
        {/* The choice stands in words too, as a colour alone says nothing. */}
        <span className="text-small text-ink">{colour === undefined ? none : words[colour]}</span>
      </div>
    </SettingsRow>
  );
}
