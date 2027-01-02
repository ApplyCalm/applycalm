// The sign-ins and sign-outs of the providers whose own tool ApplyCalm runs, one at a time for each.
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  type CliProvider,
  type CliSetup,
  isCliProvider,
} from "@applycalm/harness-bridge/cli/provider";
import { signInArgs, signInEnv, signOutArgs } from "@applycalm/harness-bridge/cli/sign-in";
import { withVariables } from "@applycalm/harness-bridge/typed";
import { accountOfKey, providerOfKey, type ToolKey } from "../shared/providers.ts";
import type {
  ProviderSignIn,
  ProviderSignInPage,
  ProviderSignInResult,
  ProviderSignOutResult,
} from "../shared/providers.ts";
import { askedOnce, type CliCatalogs, type CliServices, cliSetup } from "./cli-catalog.ts";
import type { RunCounts } from "./cli-runs.ts";
import type { SignInChanged } from "./limit-sign-ins.ts";
import type { OwnTools, ToolReading } from "./own-tools.ts";
import {
  catchesLink,
  CLOSED,
  runVendor,
  runVendorSignIn,
  type VendorPage,
} from "./vendor-sign-in.ts";

/** Grok Build's own page waits ten minutes, the longest of the four. */
const SIGN_IN_MS = 10 * 60_000;
const SIGN_OUT_MS = 30_000;
/**
 * How long the app's quit waits for a sign-out, which ended halfway may leave half an account, and
 * for the check of the account after it or after a sign-in.
 */
const QUIT_MS = 5_000;

export interface SignInServices extends CliServices {
  readonly tools: OwnTools;
  readonly cliCatalog: CliCatalogs;
  readonly runs: RunCounts;
  readonly signInChanged: SignInChanged;
  /** Aborts with `CLOSED` as the window closes, which ends every sign-in it started. */
  readonly closed: AbortSignal;
  readonly open: (link: string) => Promise<boolean>;
  readonly tell: (page: ProviderSignInPage) => void;
  readonly limitMs?: number;
  readonly stopMs?: number;
}

interface Running {
  readonly stop: AbortController;
  readonly answer: Promise<ProviderSignInResult>;
  link?: string | undefined;
}

const FOLDER = "sign-in-";
/** The names `mkdtemp` makes of it, so a folder the person named in the runs' folder stays. */
const LEFT = /^(?:job|sign-in)-[A-Za-z0-9]{6}$/;

/** The runs' folder, without what a turn or a sign-in left when the app stopped before it ended. */
export async function runsFolder(data: string): Promise<string> {
  const runsDir = join(data, "runs");
  await mkdir(runsDir, { recursive: true });
  const left = (await readdir(runsDir)).filter((name) => LEFT.test(name));
  await Promise.all(left.map((name) => rm(join(runsDir, name), { recursive: true, force: true })));
  return runsDir;
}

/** A folder for one run of a tool, removed with all in it once the tool has ended. */
async function inFolder<T>(runsDir: string, work: (cwd: string) => Promise<T>): Promise<T> {
  const cwd = await mkdtemp(join(runsDir, FOLDER));
  try {
    return await work(cwd);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/** The few variables a sign-in starts with, and over them each one the person typed. */
const envOf = (provider: CliProvider, { env, typed }: CliSetup, platform: NodeJS.Platform) =>
  withVariables(signInEnv(provider, env), typed?.variables ?? {}, platform);

interface Checking extends SignInServices {
  /** Aborts as the window closes, or once the quit has waited long enough. */
  readonly checking: AbortSignal;
}

const setAs = ({ path, home, mark }: ToolReading, provider: CliProvider) =>
  JSON.stringify([path(provider), home(provider), mark(provider)]);

/**
 * What the tool says of the account now, asked of the tool as it was set when its sign-in or
 * sign-out began. An answer about settings that were saved over since is nobody's list of models.
 */
function accountNow(services: Checking, { provider, account }: SignInOf, began: ToolReading) {
  const { tools, cliCatalog, checking } = services;
  const now = tools.now().for(account);
  return now.holds() && setAs(began, provider) === setAs(now, provider)
    ? cliCatalog.recheck(services, checking, { provider, account })
    : askedOnce(provider, { ...services, tools: began }, checking);
}

/** Whose sign-in it is: a provider's own, or that of a setup the person added. */
interface SignInOf {
  readonly provider: CliProvider;
  readonly account: string | null;
}

async function signIn(
  services: Checking,
  { provider, account: setupId, method }: ProviderSignIn,
  stop: AbortSignal,
  page: (page: VendorPage) => void,
): Promise<ProviderSignInResult> {
  const account = setupId ?? null;
  // Pressing Sign in leaves the field typed in last, which saves it.
  await services.tools.saving.idle();
  if (services.closed.aborted) return "failed";
  const tools = services.tools.now().for(account);
  if (!tools.holds()) return "failed";
  const setup = cliSetup(provider, { ...services, tools });
  if (!setup) return "missing";
  const limit = AbortSignal.timeout(services.limitMs ?? SIGN_IN_MS);
  const ended = await inFolder(services.runsDir, (cwd) =>
    runVendorSignIn({
      provider,
      program: setup.program,
      args: signInArgs(provider, method),
      env: envOf(provider, setup, services.searchRoots.platform),
      cwd,
      platform: services.searchRoots.platform,
      signal: AbortSignal.any([services.closed, stop, limit]),
      stopMs: services.stopMs,
      page,
    }),
  );
  if (!ended) return stop.aborted ? "cancelled" : limit.aborted ? "expired" : "failed";
  // The tool's word is not enough. Only a tool that answers for the account counts as signed in, and
  // until it does the waiting line goes on as it stood (line-rests.ts).
  await services.signInChanged(provider, account, "unchecked");
  const { state, models } = await accountNow(services, { provider, account }, tools);
  const unconfirmed = state === "failed";
  // With no answer the tool's word stands, and the first application in the line finds out.
  if (models.length > 0 || unconfirmed)
    await services.signInChanged(provider, account, "confirmed");
  if (models.length > 0) return "signedIn";
  return unconfirmed ? "unconfirmed" : "failed";
}

async function signOut(
  services: Checking,
  { provider, account }: SignInOf,
  giveUp: AbortSignal,
): Promise<ProviderSignOutResult> {
  await services.tools.saving.idle();
  const tools = services.tools.now().for(account);
  // A setup removed meanwhile must not sign its provider's own tool out.
  if (!tools.holds()) return "failed";
  const setup = cliSetup(provider, { ...services, tools });
  if (!setup || services.closed.aborted) return "failed";
  await inFolder(services.runsDir, (cwd) =>
    runVendor({
      program: setup.program,
      args: signOutArgs(provider),
      env: envOf(provider, setup, services.searchRoots.platform),
      cwd,
      platform: services.searchRoots.platform,
      signal: AbortSignal.any([giveUp, AbortSignal.timeout(SIGN_OUT_MS)]),
    }),
  );
  await services.signInChanged(provider, account, "signedOut");
  if (services.closed.aborted) return "failed";
  const { state } = await accountNow(services, { provider, account }, tools);
  return state === "signedOut" ? "signedOut" : "failed";
}

/** The answers still open, for the app's quit to wait for. */
function tracked() {
  const open = new Set<Promise<unknown>>();
  return {
    track: <T>(answer: Promise<T>): Promise<T> => {
      open.add(answer);
      const forget = () => open.delete(answer);
      void answer.then(forget, forget);
      return answer;
    },
    ended: () => Promise.allSettled(open),
  };
}

/** Whose sign-out it is, from the key of its setup. */
function signInOf(key: ToolKey): SignInOf {
  const provider = providerOfKey(key);
  if (provider === undefined || !isCliProvider(provider))
    throw new Error("No provider with a sign-in of its own is behind this setup.");
  return { provider, account: accountOfKey(key) };
}

export function providerSignIns(given: SignInServices) {
  // Each by the key of its setup.
  const running = new Map<ToolKey, Running>();
  const { track, ended } = tracked();
  const giveUp = new AbortController();
  const services = { ...given, checking: AbortSignal.any([given.closed, giveUp.signal]) };
  const appOpens = (provider: CliProvider) => catchesLink(provider, services.searchRoots.platform);

  const show = async (of: ProviderSignIn, mine: Running, { link, code }: VendorPage) => {
    const { provider, account } = of;
    const whose = { provider, ...(account === undefined ? {} : { account }) };
    const first = mine.link === undefined && link !== undefined;
    mine.link = link;
    const site = link === undefined ? null : new URL(link).hostname;
    const tell = (opened: boolean | null) =>
      services.tell({ ...whose, site, code: code ?? null, opened });
    if (!first || link === undefined || !appOpens(provider)) return tell(null);
    const opened = await services.open(link);
    if (!mine.stop.signal.aborted) tell(opened);
  };

  return {
    /** Starts a sign-in, or joins the one already running for the provider. */
    run: (request: ProviderSignIn): Promise<ProviderSignInResult> => {
      const { provider } = request;
      const key = request.account ?? provider;
      const last = running.get(key);
      if (last && !last.stop.signal.aborted) return last.answer;
      if (services.runs.leaving(provider)) return Promise.resolve("failed");
      const stop = new AbortController();
      // A cancelled tool may still be ending, and two would wait for the same page.
      const before = last?.answer ?? Promise.resolve();
      const answer = track(
        Promise.allSettled([before])
          .then(() =>
            signIn(services, request, stop.signal, (page) => void show(request, mine, page)),
          )
          .finally(() => {
            if (running.get(key) === mine) running.delete(key);
          }),
      );
      const mine: Running = { stop, answer };
      running.set(key, mine);
      return answer;
    },
    cancel: (key: ToolKey) => running.get(key)?.stop.abort(),
    /** The page of the running sign-in, for the person to open again or copy. None once cancelled. */
    link: (key: ToolKey) => {
      const now = running.get(key);
      return now?.stop.signal.aborted === false ? now.link : undefined;
    },
    signOut: async (key: ToolKey): Promise<ProviderSignOutResult> => {
      const whose = signInOf(key);
      if (running.has(key)) return "busy";
      const out = services.runs.whileIdle(whose.provider, () =>
        signOut(services, whose, giveUp.signal),
      );
      return (await track(out)) ?? "busy";
    },
    /** Resolves once every tool started here has ended and its folder is gone. */
    quit: async (limitMs = QUIT_MS) => {
      const limit = setTimeout(() => giveUp.abort(CLOSED), limitMs);
      await ended();
      clearTimeout(limit);
    },
  };
}
