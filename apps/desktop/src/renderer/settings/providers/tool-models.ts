// What each tool on this computer lists, and so how its sign-in or its key stands. It is asked once
// for the list of Providers and for the tool's own page, so the two always say the same.
import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { type ProviderId, providerOfKey, type ToolKey } from "../../../shared/providers.ts";
import { signInOf, useCliModels } from "./cli-models.ts";
import { useOpenCodeModels } from "./opencode-models.ts";
import { usePiModels } from "./pi-models.ts";
import { addedOf, type Checked, toolsHere } from "./provider-rows.ts";
import { asksSignIn, type SignInState, useSignInStates } from "./provider-sign-in.ts";
import type { SignInRead } from "./provider-status.ts";
import type { ProvidersSectionProps } from "./ProvidersSection.tsx";

type Listed = readonly { readonly id: string }[];

const saidOf = (models: Listed) => (models.length > 0 ? "ready" : "notSetUp");

/**
 * What the models of Pi or OpenCode say. Neither has an account. Each needs a key, and lists only the
 * models ApplyCalm can run with it. `last` is the list from before the ask that still runs.
 */
export function keyOf(now: Listed | "checking" | "failed", last: Listed | undefined): SignInRead {
  if (now === "failed") return { asking: false };
  if (now !== "checking") return { said: saidOf(now), asking: false };
  return last === undefined ? { asking: true } : { said: saidOf(last), asking: true };
}

/**
 * What `read` says of a tool whose sign-in stands at `state`. A tool can't list its models while the
 * person signs in, or after a sign-in that failed. Its Account row then offers to sign in, so the
 * list doesn't say that nobody could find out.
 */
export function whileSigningIn(read: SignInRead, state: SignInState): SignInRead {
  const offers =
    state.kind === "idle" ? !read.asking && asksSignIn(state) : state.kind !== "signingOut";
  return read.said === undefined && offers ? { ...read, said: "signedOut" } : read;
}

export interface ToolModels {
  /** How the sign-in of the setup of a key stands, or its API key. */
  readonly signIn: (key: ToolKey) => SignInRead;
  readonly cli: Pick<ReturnType<typeof useCliModels>, "viewOf" | "waiting" | "retry">;
  readonly pi: ReturnType<typeof usePiModels>;
  /** The models of a person's own API keys. */
  readonly openCode: ReturnType<typeof useOpenCodeModels>;
}

/**
 * Whether the version of Pi is still read, in any of its setups. Its models wait for that, as the
 * main process begins an ask again when it looks for Pi, and when a setup is found later.
 */
const checksPi = (live: Checked) =>
  ["pi", ...addedOf(live, "pi").map(({ id }) => id)].some(
    (key) => live.installations?.(key)?.asking ?? live.read === "checking",
  );

/**
 * Asks each tool of `live` while `visible`: once when the page opens, after each sign-in, and in each
 * check of them all. A return to the window asks again too, as people set a tool up elsewhere. None
 * of these asks opens a sign-in page.
 */
export function useToolModels(
  live: Checked & Pick<ProvidersSectionProps, "generation">,
  visible: boolean,
): ToolModels {
  const { generation = 0 } = live;
  const here = visible ? toolsHere(live) : [];
  const of = (id: ProviderId) => here.filter((key) => providerOfKey(key) === id);
  // The main process keeps an answer a few minutes. The first ask here is one of the tool itself, as
  // the person may have signed out in its own program since.
  const cli = useCliModels(cliProviders.flatMap(of), visible, { generation: generation + 1 });
  // Hidden is paused too, so Pi is asked again as Providers opens.
  const pi = usePiModels(of("pi"), { paused: !visible || checksPi(live), visit: generation });
  const openCode = useOpenCodeModels("direct", of("opencode"), generation);
  const signInStateOf = useSignInStates();
  const readOf = (key: ToolKey): SignInRead => {
    const provider = providerOfKey(key);
    if (provider === "pi") {
      const { models, previous } = pi.viewOf(key);
      return keyOf(models, previous);
    }
    if (provider === "opencode") {
      const { catalog, previous } = openCode.viewOf(key);
      return keyOf(catalog, previous);
    }
    const { said, asking } = signInOf(cli.viewOf(key));
    const read = { ...(said && { said }), asking: asking || cli.asking(key) };
    return whileSigningIn(read, signInStateOf(key));
  };
  return {
    signIn: (key) => {
      const read = readOf(key);
      // Nothing asks behind another section, so no row there waits for an answer.
      return visible || read.said === undefined ? read : { ...read, asking: false };
    },
    cli,
    pi,
    openCode,
  };
}
