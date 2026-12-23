// The message box's "@" menu, and the model it named, which stands over the box with who gets
// the application's details until the message goes.
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import { sharingWords } from "../settings/providers/provider-words.ts";
import { MARKS } from "./AgentPicker.tsx";
import { MenuPopup } from "./ComposerMenu.tsx";
import type { AskedModel } from "./model-mention.ts";
import { AccountMark } from "./ProviderRail.tsx";
import type { ModelMenu as Menu } from "./use-model-menu.ts";

interface NameProps {
  readonly model: AskedModel;
}

/** The provider's mark, the model and its provider. An account's name reads in its own direction. */
function ModelName({ model: { source, label } }: NameProps) {
  return (
    <>
      <span data-part="lead" className="relative flex h-6 min-w-6 shrink-0 items-center">
        <AccountMark source={source} marks={MARKS} />
      </span>
      <bdi dir="auto" title={label} className="min-w-0 truncate">
        {label}
      </bdi>
      <bdi title={source.name} className="max-w-1/2 shrink-0 truncate text-small text-ink-muted">
        {source.name}
      </bdi>
    </>
  );
}

export function ModelMenu({ menu }: { readonly menu: Menu }) {
  const { t } = useTranslation();
  return (
    <MenuPopup
      menu={menu}
      part="models"
      label={t("composer.askModels")}
      titled
      none={menu.reading ? t("composer.checkingModels") : t("composer.noModel")}
      align="items-center"
    >
      {(model) => <ModelName model={model} />}
    </MenuPopup>
  );
}

interface AskedProps {
  readonly model: AskedModel | undefined;
  /** The message is on its way, so its model stays. */
  readonly held: boolean;
  readonly onRemove: () => void;
}

/** The model the message asks, over the box as its files are, and who gets the application's details by it. */
export function AskedModelNote({ model, held, onRemove }: AskedProps) {
  const { t } = useTranslation();
  return (
    <div className={model ? "flex flex-col gap-1.5" : "contents"}>
      {model ? (
        <span
          data-part="asked-model"
          className="flex h-8 max-w-full items-center gap-2 self-start rounded-control border border-line bg-raised ps-1.5 text-small"
        >
          <ModelName model={model} />
          <IconButton
            icon={X}
            name={t("composer.removeModel", { model: model.label })}
            disabled={held}
            onClick={onRemove}
          />
        </span>
      ) : null}
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <p
        aria-live="polite"
        data-part="model-notice"
        className={model ? "text-small text-ink-muted" : "sr-only"}
      >
        {model ? sharingWords(t, model.agent) : null}
      </p>
    </div>
  );
}
