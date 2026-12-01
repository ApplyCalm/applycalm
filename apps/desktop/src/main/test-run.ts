/** How the end-to-end tests run the app: hidden, and in a folder of their own. */
export interface TestRun {
  readonly background: boolean;
  readonly userData: string | undefined;
}

/**
 * Reads the two variables the end-to-end tests set, in a test build only. A person's build
 * ignores them, so a variable another program left set cannot move the folder that holds the
 * person's data.
 */
export function testRun(
  env: Readonly<Record<string, string | undefined>>,
  testBuild: boolean,
): TestRun {
  if (!testBuild) return { background: false, userData: undefined };
  const userData = env["APPLYCALM_USER_DATA"];
  return {
    background: env["APPLYCALM_BACKGROUND"] === "1",
    userData: userData === undefined || userData === "" ? undefined : userData,
  };
}
