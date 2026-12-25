import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { Root } from "./Root.tsx";
import { showChoices } from "./choices.ts";
import { startI18n } from "./i18n.ts";
import { readKnownProviders } from "./known-providers.ts";
import { routeOf } from "./setup/steps.ts";

const [{ settings, setAside }] = await Promise.all([
  window.applycalm.getSettings(),
  readKnownProviders(),
]);
const i18n = await startI18n(settings.language);
showChoices(settings);
// A new data folder opens on its set-up, at the step the person was at. Any other address stays.
if (location.hash === "" && settings.setup !== undefined)
  history.replaceState(null, "", `#${routeOf(settings.setup)}`);
const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root");
createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <Root initial={settings} setAside={setAside} />
    </I18nextProvider>
  </StrictMode>,
);
