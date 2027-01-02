import FileText from "lucide-react-native/icons/file-text";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { Said } from "../../parts/Said.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { NewCvNow } from "../../use.ts";
import { startedAt } from "./new-cv-words.ts";

interface WorkingProps {
  readonly title: string;
  readonly file: string;
  /** The phone can't tell whether it still is, so nothing turns. */
  readonly old: boolean;
  readonly children?: ReactNode;
}

/** The computer is at work on the file, which nothing tells the end of. */
export function Working({ title, file, old, children }: WorkingProps) {
  const beside = useBeside();
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View style={{ flexDirection: beside, gap: SPACE.m }}>
          {old ? <Icon icon={FileText} before="body" /> : <Spinner before="body" />}
          <View style={{ flexGrow: 1, flexShrink: 1, gap: SPACE.xs }}>
            <Said weight="strong" tone={old ? "inkMuted" : "progress"}>
              {title}
            </Said>
            <Words size="small">{file}</Words>
          </View>
        </View>
        {children}
      </View>
    </Card>
  );
}

interface ReadingProps {
  readonly now: NewCvNow;
  readonly at: { readonly file: { readonly name: string }; readonly since: string };
}

/** The AI reads the file, which goes on without the phone. */
export function Reading({ now, at }: ReadingProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { old, sending, told, open } = now;
  return (
    <Working title={t("newCv.reading")} file={at.file.name} old={old}>
      <View style={{ gap: SPACE.xs }}>
        <Words size="small">{startedAt(t, at.since, language)}</Words>
        {old ? null : (
          <Words size="small" tone="inkMuted">
            {t("newCv.goesOn")}
          </Words>
        )}
      </View>
      <Button
        label={t("newCv.stop")}
        busy={sending === "stop"}
        disabled={old || sending !== undefined || told === "lost"}
        onPress={() => void open.stop()}
      />
    </Working>
  );
}
