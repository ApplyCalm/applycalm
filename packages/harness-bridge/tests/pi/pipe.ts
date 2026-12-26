// Hold the launcher's pipes open until the test removes the file named here.
import { watch } from "node:fs";
const watcher = watch(process.argv[2] ?? "", () => watcher.close());
process.send?.("ready");
