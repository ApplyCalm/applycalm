// "Tailor with two models" on the CV card: T3 Code sends one prompt to several models
// (ComposerModelPicker.tsx), and here two models tailor one CV for the person to compare.
import { Button, Dialog } from "@applycalm/ui";
import { Columns2 } from "lucide-react";
import { type ReactNode, use, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TwoModelsSite } from "../../shared/forks.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { isolated } from "../format.ts";
import { CommandDismissed, CoversPage } from "../frame/covered.ts";
import { runnerName, sharingWords } from "../settings/providers/provider-words.ts";
import { SettingsAgentPicker } from "./SettingsAgentPicker.tsx";
import { BoardRisk, SiteAddress } from "./SiteAddress.tsx";
import { isTool, withPick } from "./two-agents.ts";
import { TwoModelsContext, type TwoModelsOffer } from "./two-models.ts";
import { useModelNames } from "./use-model-names.ts";

interface ModelFieldProps {
  readonly label: string;
  readonly hint: string;
  readonly agent: Agent;
  readonly model: string;
  readonly settings: Settings;
  readonly onPick: (agent: Agent) => void;
}

function ModelField({ label, hint, agent, model, settings, onPick }: ModelFieldProps) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-1">
      <h3 id={id} className="text-body font-medium">
        {label}
      </h3>
      <div data-part="agent-field" className="flex">
        <SettingsAgentPicker
          agent={agent}
          settings={settings}
          applies={hint}
          modelFirst={model}
          onPick={(change) => onPick(withPick(agent, change))}
        />
      </div>
      <p className="text-small text-ink-muted">{hint}</p>
    </div>
  );
}

function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-small font-medium text-ink-muted">{title}</h3>
      {children}
    </section>
  );
}

/** The form the press confirms for the copy too, as the card about its site shows it. */
function CopySite({ site }: { readonly site: TwoModelsSite }) {
  const { t } = useTranslation();
  return (
    <Part title={t("twoModels.siteTitle")}>
      <SiteAddress host={new URL(site.address).hostname} address={site.address} />
      <p className="mt-1 text-body text-pretty">
        {site.board ? t("twoModels.siteBoard") : t("twoModels.site")}
      </p>
      {site.board ? <BoardRisk /> : null}
      {site.ashby ? <p className="text-body text-pretty">{t("site.ashby")}</p> : null}
    </Part>
  );
}

interface DialogProps {
  readonly offer: TwoModelsOffer;
  readonly cv: { readonly id: string; readonly name: string };
  readonly language: string;
  readonly onClose: (event?: Event) => void;
}

/** The two agents picked, and the start with them. */
function useStart({ offer, cv, language, onClose }: DialogProps) {
  const [first, setFirst] = useState(offer.agent);
  const [second, setSecond] = useState(offer.agent);
  const [state, setState] = useState<"idle" | "busy" | "changed" | "failed">("idle");
  const start = async (event: Event) => {
    setState("busy");
    try {
      const answer = await offer.start({ cv: cv.id, language, first, second });
      if (answer === "started") onClose(event);
      else setState("changed");
    } catch (error) {
      // The dialog says that nothing started. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return { first, setFirst, second, setSecond, state, start };
}

interface SharingProps {
  readonly agents: readonly [Agent, Agent];
  readonly settings: Settings;
}

/** Who receives the data of either version, once for one provider, with both of its accounts. */
function Sharing({ agents, settings }: SharingProps) {
  const { t } = useTranslation();
  const [first, second] = agents;
  const accountName = ({ account }: Agent) =>
    runnerName(t, {
      name: settings.codexAccounts?.find(({ id }) => id === account)?.name ?? null,
    });
  const said =
    agents.some(isTool) || first.account === second.account
      ? agents.map((agent) => sharingWords(t, agent))
      : [
          t("twoModels.sharingAccounts", {
            first: isolated(accountName(first)),
            second: isolated(accountName(second)),
          }),
        ];
  return (
    <Part title={t("twoModels.sharingTitle")}>
      {[...new Set(said)].map((words) => (
        <p key={words} className="text-body">
          {words}
        </p>
      ))}
    </Part>
  );
}

function TwoModelsDialog(props: DialogProps) {
  const { offer, cv, onClose } = props;
  const { t } = useTranslation();
  const { settings, site } = offer;
  const { first, setFirst, second, setSecond, state, start } = useStart(props);
  const models = useModelNames([first, second]);
  const same = models.same(first, second);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("twoModels.title")}
      description={t("twoModels.intro", { cv: isolated(cv.name) })}
      footer={
        <>
          <Button onClick={(event) => onClose(event.nativeEvent)}>{t("commands.cancel")}</Button>
          <Button
            kind="main"
            icon={Columns2}
            disabled={same || state === "busy"}
            onClick={(event) => void start(event.nativeEvent)}
          >
            {t("twoModels.start")}
          </Button>
        </>
      }
    >
      <CoversPage />
      <div className="grid grid-cols-2 gap-4">
        <ModelField
          label={t("twoModels.first")}
          hint={t("twoModels.firstHint")}
          agent={first}
          model={models.nameOf(first)}
          settings={settings}
          onPick={setFirst}
        />
        <ModelField
          label={t("twoModels.second")}
          hint={t("twoModels.secondHint")}
          agent={second}
          model={models.nameOf(second)}
          settings={settings}
          onPick={setSecond}
        />
      </div>
      {same ? <p className="text-body">{t("twoModels.same")}</p> : null}
      <Sharing agents={[first, second]} settings={settings} />
      {site === null ? null : <CopySite site={site} />}
      <p className="text-small text-ink-muted">{t("twoModels.cost")}</p>
      {state === "changed" || state === "failed" ? (
        <p role="alert" className="text-small text-danger">
          {state === "changed" ? t("twoModels.changed") : t("fork.failed")}
        </p>
      ) : null}
    </Dialog>
  );
}

interface TwoModelsProps {
  readonly cv: { readonly id: string; readonly name: string } | undefined;
  readonly language: string | undefined;
}

/** The CV card's button that opens the choice of two models, where the app offers it. */
export function TwoModels({ cv, language }: TwoModelsProps) {
  const { t } = useTranslation();
  const offer = use(TwoModelsContext);
  const [open, setOpen] = useState(false);
  const dismissed = use(CommandDismissed);
  // The second press of a double click must not reach the employer's page.
  const close = (event?: Event) => {
    dismissed?.(event);
    setOpen(false);
  };
  if (offer === undefined || language === undefined) return null;
  return (
    <>
      <Button
        kind="plain"
        icon={Columns2}
        aria-haspopup="dialog"
        disabled={cv === undefined}
        onClick={() => setOpen(true)}
      >
        {t("twoModels.open")}
      </Button>
      {open && cv !== undefined ? (
        <TwoModelsDialog {...{ offer, cv, language }} onClose={close} />
      ) : null}
    </>
  );
}
