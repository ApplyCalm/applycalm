/// <reference lib="dom" />
// The page. Sending the form asks the main process to echo the field, and shows its answer.
type SpikeApi = { echo: (text: string) => Promise<unknown> };

// Exported so the file is a module, and its names stay apart from the package spike's page.
export const isSpikeApi = (value: unknown): value is SpikeApi =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, "echo") === "function";

const api: unknown = Reflect.get(window, "spike");
if (!isSpikeApi(api)) throw new Error("The preload exposed no echo call");
const form = document.querySelector("#ask");
const field = document.querySelector("#text");
const reply = document.querySelector("#reply");
if (!(form instanceof HTMLFormElement) || !(field instanceof HTMLInputElement) || reply === null)
  throw new Error("The page is missing its form, field or reply");

const send = async () => {
  const answer = await api.echo(field.value);
  reply.textContent = typeof answer === "string" ? answer : "";
};

// A refused call shows its message where the answer would be.
const showFailure = (cause: unknown) => {
  reply.textContent = cause instanceof Error ? cause.message : String(cause);
};

form.addEventListener("submit", (event) => {
  event.preventDefault();
  send().catch(showFailure);
});
