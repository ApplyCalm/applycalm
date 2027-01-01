// What each line under the live page says. Its marks stand apart (line-words.ts), as no unit test can
// load their icons.
import type { Line } from "@applycalm/core/phone-side/live/line";
import type { TFunction } from "i18next";

export const lineTexts = (t: TFunction): Readonly<Record<Line, string>> => ({
  asks: t("live.waits"),
  message: t("live.takeToAnswer"),
  messageThere: t("live.answerThere"),
  held: t("live.held"),
  takeToSend: t("live.takeToSend"),
  stands: t("live.stands"),
  notOpened: t("live.notOpened"),
  takeNotOpened: t("live.takeNotOpened"),
  notOpenedThere: t("live.notOpenedThere"),
  crashed: t("live.crashed"),
  takeCrashed: t("live.takeCrashed"),
  crashedThere: t("live.crashedThere"),
  review: t("live.review"),
  yours: t("browser.personDriving"),
  late: t("live.late"),
  working: t("announce.working"),
  ownSetup: t("live.ownSetup"),
  pointing: t("live.pointing"),
  took: t("live.told.took"),
  takeFirst: t("live.told.takeFirst"),
  missed: t("live.told.missed"),
  formChanged: t("browser.formChanged"),
  unheard: t("live.told.unheard"),
  taken: t("live.told.taken"),
  unsure: t("live.told.unsure"),
  lost: t("live.told.lost"),
  refused: t("live.told.refused"),
  cut: t("live.told.cut"),
  tapFirst: t("live.told.tapFirst"),
  formSent: t("live.told.formSent"),
  maybeSent: t("live.told.maybeSent"),
  listGone: t("live.told.listGone"),
});
