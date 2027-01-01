// What provider-check-quit.test.ts runs: asks the Pi of a made-up computer for its version, and quits
// before the answer, as an app the person closes does.
import { existsSync, watch } from "node:fs";
import { join } from "node:path";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { checkProvider } from "../../src/main/provider-check.ts";

const [home = ""] = process.argv.slice(2);
const roots = { pathDirs: [join(home, "bin")], home, appDirs: [], platform: process.platform };
watch(home, () => {
  if (existsSync(join(home, "asked"))) process.exit(0);
});
await checkProvider(PROVIDERS.pi, roots, { PATH: "/usr/bin:/bin" }, null);
throw new Error("The check was over before the app quit.");
