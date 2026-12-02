// The dev build of scripts/dev.ts takes its page from Vite's dev server, for hot reload, as T3 Code's
// desktop dev mode does. A person's build ignores the variable, so it always serves its own page.

const LOOPBACK: ReadonlySet<string> = new Set(["127.0.0.1", "localhost"]);

/** The dev server's origin, in a dev build only. A dev server on another machine is refused. */
export function devOrigin(
  env: Readonly<Record<string, string | undefined>>,
  devBuild: boolean,
): string | undefined {
  if (!devBuild) return undefined;
  const address = env["APPLYCALM_DEV_URL"] ?? "";
  const url = URL.canParse(address) ? new URL(address) : undefined;
  if (url?.protocol !== "http:" || !LOOPBACK.has(url.hostname))
    throw new Error(`A dev build needs a dev server on this machine, not "${address}"`);
  return url.origin;
}
