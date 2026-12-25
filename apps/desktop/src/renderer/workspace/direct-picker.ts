// The picker's models of Pi and OpenCode, in each setup of theirs, and what is said while one lists none.
import type { ToolKey } from "../../shared/providers.ts";
import { isOpenCodeChoice, isPiModelId, type OpenCodeModels } from "../../shared/settings.ts";
import { useOpenCodeModels } from "../settings/providers/opencode-models.ts";
import { usePiModels } from "../settings/providers/pi-models.ts";
import { useWindowReturn } from "../settings/providers/use-installations.ts";
import type { PickChoice } from "./AgentTraits.tsx";
import type { FavoriteModel } from "./model-favorites.ts";
import { sourceOf } from "./pending-picks.ts";
import type { ModelProps, Source } from "./picker-models.ts";
import { keyOf, keysOf } from "./sources.ts";

export const offersPi = (props: ModelProps) =>
  !!(props.piInPicker || props.agent.pi || props.piModel);
export const offersDirect = (props: ModelProps) =>
  !!(props.directInPicker || props.agent.openCode || props.directModel);

const isDirect = (model: string) => isOpenCodeChoice({ source: "direct", model });

/** What one setup lists, by its source in the menu. */
export interface DirectCatalog {
  readonly status: "loading" | "failed" | undefined;
  /** The last list, which shows until the new one is there. Undefined for none yet. */
  readonly models: OpenCodeModels | undefined;
  /** The starred models that show though no list names them. */
  readonly saved: readonly string[];
  /** The tool answered with no model, as before it has an account or a key. */
  readonly signIn: boolean;
}

function statusOf(asked: boolean, result: OpenCodeModels | "checking" | "failed") {
  if (!asked || typeof result !== "string") return undefined;
  return result === "checking" ? ("loading" as const) : ("failed" as const);
}

const NONE: readonly ToolKey[] = [];

export function useDirectPicker(
  props: ModelProps,
  open: boolean,
  favorites: readonly FavoriteModel[],
) {
  const visit = useWindowReturn(offersPi(props) && !props.settingsOpen);
  const piKeys = open && offersPi(props) ? keysOf(props, "pi") : NONE;
  const openCodeKeys = open && offersDirect(props) ? keysOf(props, "opencode") : NONE;
  const pi = usePiModels(piKeys, { model: props.piModel, paused: props.settingsOpen, visit });
  const openCode = useOpenCodeModels("direct", openCodeKeys);
  const starred = (source: string, isModel: (model: string) => boolean) =>
    favorites.flatMap((one) => (one.source === source && isModel(one.model) ? [one.model] : []));
  const piOf = (source: string): DirectCatalog => {
    const asked = piKeys.includes(source);
    const { models, previous } = pi.viewOf(source);
    return {
      status: statusOf(asked, models),
      models:
        models === "checking" && previous ? previous : typeof models === "string" ? [] : models,
      saved: asked ? starred(source, isPiModelId) : [],
      signIn: asked && typeof models !== "string" && models.length === 0,
    };
  };
  const openCodeOf = (source: string): DirectCatalog => {
    const asked = openCodeKeys.includes(keyOf(source));
    const { catalog, direct } = openCode.viewOf(keyOf(source));
    const status = statusOf(asked, catalog);
    return {
      status,
      models: direct,
      saved: status && !direct ? starred(source, isDirect) : [],
      signIn: asked && typeof catalog !== "string" && catalog.length === 0,
    };
  };
  return { piOf, openCodeOf, retryPi: pi.retry, retryOpenCode: openCode.retry };
}

export type DirectPicker = ReturnType<typeof useDirectPicker>;

const says = (all: readonly DirectCatalog[], status: DirectCatalog["status"]) =>
  all.some((one) => one.status === status);
const empty = (all: readonly DirectCatalog[]) =>
  all.length > 0 && all.every(({ signIn }) => signIn);

/** What the setups of `sources` say together: why one lists nothing, and how to ask again. */
export function directStatus(sources: readonly Source[], direct: DirectPicker) {
  const pi = sources.filter(({ kind }) => kind === "pi").map(({ id }) => id);
  const pis = pi.map(direct.piOf);
  const openCodes = sources
    .filter(({ kind }) => kind === "openCode")
    .map(({ id }) => direct.openCodeOf(id));
  const [piFailed, openCodeFailed] = [says(pis, "failed"), says(openCodes, "failed")];
  const loading = says([...pis, ...openCodes], "loading");
  return {
    status: loading
      ? ("loading" as const)
      : piFailed || openCodeFailed
        ? ("failed" as const)
        : undefined,
    pi: piFailed,
    openCode: openCodeFailed,
    checkingOpenCode: says(openCodes, "loading"),
    piSignIn: empty(pis),
    signIn: empty(openCodes),
    retry:
      piFailed || openCodeFailed
        ? () => {
            for (const id of pi) if (direct.piOf(id).status === "failed") direct.retryPi(id);
            if (openCodeFailed) direct.retryOpenCode();
          }
        : undefined,
  };
}

export function directChoices(
  source: Source,
  props: ModelProps,
  direct: Pick<DirectPicker, "piOf" | "openCodeOf">,
): PickChoice[] {
  const pi = source.kind === "pi";
  const { status, models = [], saved } = pi ? direct.piOf(source.id) : direct.openCodeOf(source.id);
  const checking = pi && status === "loading";
  const starts = keyOf(source.id) === (props.agentSetup ?? (pi ? "pi" : "opencode"));
  const configured = starts ? (pi ? props.piModel : props.directModel) : undefined;
  const current = source.id === sourceOf(props.agent) ? props.agent.model : null;
  const names = new Map(models.map(({ id, name }) => [id, name]));
  const defaults = checking ? [] : [configured, current];
  return [...new Set([...defaults, ...names.keys(), ...saved])].flatMap((value) => {
    if (!value) return [];
    return [
      {
        value,
        label: value,
        fromCodex: true,
        alias: names.get(value),
        unavailable: pi
          ? checking || (value !== configured && value !== current && !names.has(value))
          : status !== undefined || !names.has(value),
      },
    ];
  });
}
