import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { Root } from "./Root.tsx";
import { startI18n } from "./i18n.ts";

const { settings, setAside } = await window.applycalm.getSettings();
const i18n = await startI18n(settings.language);
const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root");
createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <Root initial={settings} setAside={setAside} />
    </I18nextProvider>
  </StrictMode>,
);
