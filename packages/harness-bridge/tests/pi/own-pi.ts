// Runs ApplyCalm's extension for the person's own setup on a stand-in for Pi whose active tools are
// the arguments after the first, which names what Pi does then: it asks its model, or ends for a
// reason. Prints "on" when the extension lets Pi go on. The variables come from the test.
import ownSetup from "../../src/pi/own-extension.ts";

const [, , does, ...active] = process.argv;
const handlers = new Map<string, (...args: never[]) => unknown>();
ownSetup({
  getActiveTools: () => active,
  getAllTools: () => [],
  registerMcpServer: () => {},
  on: (name: string, handler: (...args: never[]) => unknown) => void handlers.set(name, handler),
});
const name = does === "asks" ? "before_provider_request" : "session_shutdown";
const handler = handlers.get(name);
if (!handler) throw new Error(`Nothing hears ${name}`);
Reflect.apply(handler, undefined, [{ reason: does }]);
process.stdout.write("on");
