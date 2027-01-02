import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated } from "../../isolated.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Outside } from "../../parts/Outside.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { type NewCvNow, useFileOnItsWay } from "../../use.ts";
import { MOST_MB } from "../cv/file-words.ts";
import { Sending } from "../cv/FileParts.tsx";
import { usePickNew } from "./use-pick-new.ts";
import { ByHand, WhyNoNewFile } from "./WhyNoNewFile.tsx";

/** What happens with a file, and the button that picks one. It shows the file while it is sent. */
export function ChooseFile({ now }: { readonly now: NewCvNow }) {
  const { t } = useTranslation();
  const { picking, pick } = usePickNew(now.open);
  const way = useFileOnItsWay();
  const { file, sending, told, old, open } = now;
  const mine = sending === "file";
  return (
    <>
      <Outside>
        <Words size="title" weight="bold" heading>
          {t("newCv.start")}
        </Words>
        <Words>{t("newCv.startHelp")}</Words>
      </Outside>
      <Card>
        <View style={{ gap: SPACE.m, padding: SPACE.l }}>
          {mine && file !== undefined ? (
            <Sending sent={file} onStop={open.stopFile} />
          ) : (
            <>
              <WhyNoNewFile told={told} />
              {way === undefined ? null : (
                <Said size="small" tone="inkMuted">
                  {t("cvs.file.other", { file: isolated(way.name) })}
                </Said>
              )}
              <Button
                kind="main"
                label={t("cvs.file.choose")}
                disabled={old || picking || way !== undefined}
                onPress={() => void pick()}
              />
              <Words size="small" tone="inkMuted">
                {t("cvs.file.kinds", { size: MOST_MB })}
              </Words>
              <ByHand told={told} />
            </>
          )}
        </View>
      </Card>
    </>
  );
}
