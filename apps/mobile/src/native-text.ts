// The words the phone's own system shows for the app, when it asks to use the camera and the local
// network. app.config.ts writes them into the iPhone app, in every language.
import { createInstance } from "i18next";
import { type Language, LANGUAGES, messageResources } from "./languages.ts";

function systemWords(language: Language) {
  const words = createInstance();
  void words.init({
    lng: language,
    defaultNS: "app",
    resources: messageResources(),
    initAsync: false,
  });
  const { t } = words;
  return {
    NSCameraUsageDescription: t("native.camera"),
    NSLocalNetworkUsageDescription: t("native.network"),
  };
}

export const SYSTEM_WORDS = LANGUAGES.map((language) => ({
  language,
  words: systemWords(language),
}));
