// Runs ApplyCalm's Pi extension on a stand-in for Pi whose active tools are the arguments, and
// prints the prompt a turn gets. The extension ends this process when a tool may not be there.
import prompt from "../../src/pi/prompt.ts";

let request = () => {};
prompt({
  getActiveTools: () => process.argv.slice(2),
  on(name, handler) {
    if (name === "before_provider_request") request = () => handler({ systemPrompt: "" });
    else process.stdout.write(String(handler({ systemPrompt: "Pi's own" })?.systemPrompt));
  },
});
request();
