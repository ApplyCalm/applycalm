import type { RefObject } from "react";
import { cliOf } from "../../../shared/settings.ts";
import { setupInUse } from "./codex-page.ts";
import { ProviderDetail, type SetupPlace } from "./ProviderDetail.tsx";
import { addedOf, toolState } from "./provider-rows.ts";
import type { ProvidersSectionProps, ShownProviders } from "./ProvidersSection.tsx";

/** The page's setup, when the person added it, or undefined for the provider's own. */
const accountOf = (section: ProvidersSectionProps) =>
  addedOf(section, section.selected).find(({ id }) => id === section.selectedAccount);

/** The model new applications start with, where it is one of this page's setup. */
function startsWithOf(props: ProvidersSectionProps, account: string | undefined) {
  const { selected, piModel, cliModel, openCode } = props;
  if (setupInUse(props, selected)?.id !== account) return undefined;
  if (selected === "pi") return piModel;
  if (selected === "opencode") return openCode?.model;
  return cliOf(cliModel) === selected ? cliModel : undefined;
}

function placeOf(section: ProvidersSectionProps): SetupPlace {
  const { selected, added, actions } = section;
  const account = accountOf(section);
  const colour = added?.ownColours?.[selected];
  return {
    account,
    look: account ?? (colour === undefined ? undefined : { colour }),
    coloured: addedOf(section, selected).length > 0,
    onColour: (next) => actions.onSetupLook({ id: account?.id ?? selected, colour: next }),
    onRename: (name) => account && actions.onSetupLook({ id: account.id, name }),
    onRemove: () => account && actions.onRemoveSetup(account.id),
  };
}

interface ToolPageProps {
  readonly section: ShownProviders;
  readonly slow: ReadonlySet<string>;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}

/** The page of the chosen provider or of a setup added to it, for every provider but Codex. */
export function ToolPage({ section, slow, headingRef }: ToolPageProps) {
  const { selected, actions, pickerState } = section;
  const place = placeOf(section);
  const account = place.account?.id;
  const key = account ?? selected;
  const installation = section.installations?.(key);
  const { provider, phase, status } = toolState(section, selected, account);
  return (
    <ProviderDetail
      pickerState={pickerState && { ...pickerState, headingRef }}
      starts={startsWithOf(section, account)}
      provider={provider}
      place={place}
      setups={section.setups}
      phase={phase}
      status={status}
      slow={slow.has(key)}
      news={section.news?.get(key)}
      models={section.models}
      generation={section.generation}
      refreshing={!!installation?.refreshing}
      scanning={!!installation?.scanning}
      installing={section.installing.has(selected)}
      notice={section.notices[key] ?? section.notices[selected]}
      onInstall={() => actions.onInstall(selected)}
      onCancelInstall={() => actions.onCancelInstall(selected)}
      onGuide={() => actions.onGuide(selected)}
    />
  );
}
