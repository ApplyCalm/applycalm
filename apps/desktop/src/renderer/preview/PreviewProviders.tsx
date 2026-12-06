import type { ProviderId } from "../../shared/providers.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { ProviderNotice } from "../settings/providers/ProviderDetail.tsx";
import { type ProvidersRead, ProvidersSection } from "../settings/providers/ProvidersSection.tsx";
import { providerInRoute } from "../settings/providers/provider-route.ts";
import {
  CODEX,
  CODEX_MISSING,
  CODEX_SIGNED_OUT,
  NO_PROVIDERS,
  PROVIDERS,
} from "./data/providers.ts";

interface Variant {
  readonly read: ProvidersRead;
  readonly codex: CodexView;
  readonly notice?: ProviderNotice;
  readonly installing?: boolean;
  readonly signingIn?: boolean;
}

/** Each state of Providers, by the address after the provider, as "settings/claude/nothing". */
const VARIANTS: Readonly<Record<string, Variant>> = {
  "signed-out": { read: PROVIDERS, codex: CODEX_SIGNED_OUT },
  "signing-in": {
    read: PROVIDERS,
    codex: CODEX_SIGNED_OUT,
    signingIn: true,
    notice: "signingInHint",
  },
  nothing: { read: NO_PROVIDERS, codex: CODEX_MISSING },
  installing: {
    read: NO_PROVIDERS,
    codex: CODEX_MISSING,
    installing: true,
    notice: "installingHint",
  },
  "install-failed": { read: NO_PROVIDERS, codex: CODEX_MISSING, notice: "installFailed" },
  checking: { read: "checking", codex: "loading" },
  failed: { read: "failed", codex: "failed" },
};

const nothing = (): undefined => undefined;

/** Providers on made-up data, for the address. A first run finds no provider. */
export function PreviewProviders({
  route,
  first,
}: {
  readonly route: string;
  readonly first: boolean;
}) {
  const { id, rest } = providerInRoute(route);
  const named = rest[0] === undefined ? undefined : VARIANTS[rest[0]];
  const variant: Variant =
    named ??
    (first ? { read: NO_PROVIDERS, codex: CODEX_MISSING } : { read: PROVIDERS, codex: CODEX });
  const notices: Partial<Record<ProviderId, ProviderNotice>> =
    variant.notice === undefined ? {} : { [id]: variant.notice };
  return (
    <ProvidersSection
      read={variant.read}
      selected={id}
      codex={variant.codex}
      savedPath=""
      savedModel=""
      savedEffort=""
      savedSpeed=""
      signingIn={variant.signingIn === true}
      installing={new Set(variant.installing === true ? [id] : [])}
      notices={notices}
      actions={{
        onRefresh: nothing,
        onInstall: nothing,
        onGuide: nothing,
        onSignIn: nothing,
        onCancelSignIn: nothing,
        onPickModel: nothing,
        onPickEffort: nothing,
        onPickSpeed: nothing,
        onSavePath: nothing,
        onBrowse: nothing,
      }}
    />
  );
}
