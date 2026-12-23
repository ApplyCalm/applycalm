// What a test can ask of the app it starts, beside the values it reads from its environment.
export interface StartOptions {
  readonly preserveTabScheme?: boolean;
  /** A site that is this computer, and no other site is found then. */
  readonly siteHere?: string;
  /** A file that starts the main process in place of the packed app's own. */
  readonly main?: string;
}

/** Sends `site` to this computer, and finds no other site. */
export const resolverRules = (site: string): string =>
  `--host-resolver-rules=MAP ${site} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`;
