// Hold the launcher's pipes open until the test removes its files.
import { watch } from "node:fs";
const watcher = watch("calls", () => watcher.close());
process.send?.("ready");
