/// <reference lib="dom" />
// The page asks the main process for one answer, shows it, and reports what it shows.
type SpikeApi = {
  echo: (text: string) => Promise<unknown>;
  done: (shown: string) => Promise<unknown>;
};

async function start(api: SpikeApi) {
  const reply = await api.echo("hello");
  const output = document.querySelector("#reply");
  if (output === null) throw new Error("The page has no #reply element");
  output.textContent = typeof reply === "string" ? reply : "";
  await api.done(output.textContent);
}

const api: unknown = Reflect.get(window, "spike");
if (typeof api !== "object" || api === null) throw new Error("The preload exposed nothing");
void start(api as SpikeApi);
