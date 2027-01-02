import type { ImportNow } from "@applycalm/core/phone-link/cv-import";
import type { PhoneAgent } from "@applycalm/core/phone-link/find-jobs";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import FileText from "lucide-react-native/icons/file-text";
import Monitor from "lucide-react-native/icons/monitor";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { type NewCvNow, useDayNow, useFileOnItsWay } from "../../use.ts";
import { endedWords, goesToWords } from "./new-cv-words.ts";
import { Working } from "./Reading.tsx";
import { usePickNew } from "./use-pick-new.ts";
import { ByHand, WhyNoNewFile } from "./WhyNoNewFile.tsx";

type WithFile = Extract<ImportNow, { readonly kind: "file" }>;

/** Where a person turns off that OpenAI trains its models on what Codex sends. */
const DATA_CONTROLS = "https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt";

/** What OpenAI may do with the text, and the page where the person turns that off. */
function Training() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const opens = async () => {
    setFailed(false);
    const [{ status }] = await Promise.allSettled([Linking.openURL(DATA_CONTROLS)]);
    setFailed(status === "rejected");
  };
  return (
    <>
      <Words size="small">{t("newCv.goesTo.training")}</Words>
      {failed ? <Said tone="danger">{t("newCv.goesTo.notOpened")}</Said> : null}
      <Button kind="quiet" label={t("newCv.goesTo.controls")} onPress={() => void opens()} />
    </>
  );
}

/** Who gets the text, which the person reads before they have the file read. */
function GoesTo({ agent }: { readonly agent: PhoneAgent | null }) {
  const { t } = useTranslation();
  if (agent === null)
    return (
      <Card title={t("newCv.goesTo.title")}>
        <View style={{ padding: SPACE.l }}>
          <Marked icon={Monitor} tone="inkMuted" size="body" text={t("newCv.noAgent")} />
        </View>
      </Card>
    );
  return (
    <Card title={t("newCv.goesTo.title")}>
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words weight="medium">{goesToWords(t, agent)}</Words>
        {agent.provider === "codex" ? <Training /> : null}
        <Words size="small" tone="inkMuted">
          {t("newCv.goesTo.other")}
        </Words>
      </View>
    </Card>
  );
}

/** Why the last run brought nothing, where one did. */
function LastRun({ ended }: { readonly ended: NonNullable<WithFile["ended"]> }) {
  const { t } = useTranslation();
  const now = { now: useDayNow(), language: useLanguage() };
  const { title, help, there } = endedWords(t, ended, now);
  return (
    <Card>
      <View style={{ gap: SPACE.s, padding: SPACE.l }}>
        <Marked icon={CircleAlert} tone="attention" size="body" text={title} state />
        {there === true ? (
          <Marked icon={Monitor} tone="inkMuted" size="body" text={help} />
        ) : (
          <Words>{help}</Words>
        )}
      </View>
    </Card>
  );
}

/** The file is on the computer, and the person has it read or takes another one. */
export function FileThere({ now, at }: { readonly now: NewCvNow; readonly at: WithFile }) {
  const { t } = useTranslation();
  const { picking, pick } = usePickNew(now.open);
  const way = useFileOnItsWay();
  const { open, sending, old, told } = now;
  const { file, opening, stopping, agent, ended } = at;
  if (opening === true) return <Working title={t("newCv.opening")} file={file.name} old={old} />;
  const off = old || sending !== undefined || told === "lost" || stopping === true;
  return (
    <>
      {ended === undefined ? null : <LastRun ended={ended} />}
      <Card title={t("newCv.yourFile")}>
        <View style={{ gap: SPACE.s, padding: SPACE.l }}>
          <Marked icon={FileText} tone="link" size="body" text={file.name} />
          <Words size="small" tone="inkMuted">
            {stopping === true ? t("newCv.stopping") : t("newCv.ready")}
          </Words>
          <WhyNoNewFile told={told} />
          <ByHand told={told} />
        </View>
      </Card>
      <GoesTo agent={agent} />
      <View style={{ gap: SPACE.m }}>
        <Button
          kind="main"
          label={ended === undefined ? t("newCv.read") : t("newCv.readAgain")}
          busy={sending === "read"}
          disabled={off || agent === null}
          onPress={() => void open.read()}
        />
        <Button
          label={t("newCv.chooseOther")}
          disabled={off || picking || way !== undefined}
          onPress={() => void pick()}
        />
        <Button
          kind="text"
          label={t("newCv.remove")}
          busy={sending === "drop"}
          disabled={off}
          onPress={() => void open.drop()}
        />
      </View>
    </>
  );
}
