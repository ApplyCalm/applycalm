// What the person gives in the steps of Add provider, before the setup is saved, as T3 Code's
// AddProviderInstanceDialog keeps it: each provider with a name, a colour and fields of its own.
import type { AccountColour } from "../../../shared/account-look.ts";
import type { ProviderId } from "../../../shared/providers.ts";
import type { SetupAdd } from "../../../shared/setup-calls.ts";
import type { ToolChange, ToolSetup } from "../../../shared/tool-setup.ts";

export const ADD_STEPS = ["provider", "name", "tool"] as const;
export type AddProviderStep = (typeof ADD_STEPS)[number];

interface Look {
  readonly name: string;
  readonly colour: AccountColour | null;
}

export interface ProviderDraft {
  readonly step: AddProviderStep;
  readonly provider: ProviderId;
  /** The name each setup starts with. */
  readonly usual: string;
  readonly looks: Partial<Readonly<Record<ProviderId, Look>>>;
  readonly tools: Partial<Readonly<Record<ProviderId, ToolChange>>>;
  /** Whether the person tried to go on without a name, which then says what it needs. */
  readonly tried: boolean;
}

export const newDraft = (usual: string): ProviderDraft => ({
  step: "provider",
  provider: "codex",
  usual,
  looks: {},
  tools: {},
  tried: false,
});

export const lookOf = ({ looks, provider, usual }: ProviderDraft): Look =>
  looks[provider] ?? { name: usual, colour: null };

export const isUnnamed = (draft: ProviderDraft): boolean => lookOf(draft).name.trim() === "";

/** The draft at `wanted`, or at the name when it is on the way there and still empty. */
export function atStep(draft: ProviderDraft, wanted: AddProviderStep): ProviderDraft {
  const stopped = wanted === "tool" && isUnnamed(draft);
  return stopped ? { ...draft, step: "name", tried: true } : { ...draft, step: wanted };
}

export const onProvider = (draft: ProviderDraft, provider: ProviderId): ProviderDraft => ({
  ...draft,
  provider,
  tried: false,
});

export const withLook = (draft: ProviderDraft, look: Partial<Look>): ProviderDraft => ({
  ...draft,
  looks: { ...draft.looks, [draft.provider]: { ...lookOf(draft), ...look } },
});

/** The draft with `change` in the fields of its provider. A locked value it leaves out stays. */
export function withFields(draft: ProviderDraft, change: ToolChange): ProviderDraft {
  const { provider } = change;
  const before = draft.tools[provider];
  const typed = (name: string) => before?.variables?.find((one) => one.name === name)?.value;
  const variables = change.variables?.map((one) => {
    const value = one.value ?? typed(one.name);
    return value === undefined ? one : { ...one, value };
  });
  const next = { ...before, ...change, ...(variables ? { variables } : {}) };
  return { ...draft, tools: { ...draft.tools, [provider]: next } };
}

/** The fields typed for `provider` as its rows show saved ones, which a locked value never is. */
export function fieldsOf({ tools }: ProviderDraft, provider: ProviderId): ToolSetup {
  const { path, home, args, variables = [] } = tools[provider] ?? {};
  return {
    ...(path ? { path } : {}),
    ...(home ? { home } : {}),
    ...(args ? { args } : {}),
    ...(variables.length === 0
      ? {}
      : {
          variables: variables.map(({ name, sensitive, value = "" }) =>
            sensitive ? { name, sensitive } : { name, sensitive, value },
          ),
        }),
  };
}

/** The setup as the main process adds it. */
export function setupToAdd(draft: ProviderDraft): SetupAdd {
  const { name, colour } = lookOf(draft);
  const { provider } = draft;
  const given = Object.entries(draft.tools[provider] ?? {}).filter(([, value]) => value !== "");
  return {
    name: name.trim(),
    ...(colour === null ? {} : { colour }),
    tool: { ...Object.fromEntries(given), provider },
  };
}
